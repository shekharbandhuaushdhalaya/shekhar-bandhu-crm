const express = require('express');
const { validate } = require('../../middleware/validate');
const { z } = require('zod');
const socialSchemas = {
  publish: z.object({
    platforms: z.array(z.string()).optional(),
    text: z.string().optional(),
    imageUrl: z.string().optional(),
  }).passthrough(),
};

const router = express.Router();
const SocialIntegration = require('../../models/SocialIntegration');
const jwt = require('jsonwebtoken');
const config = require('../../src/config');
const { authorize } = require('../../middleware/authorize');
const idempotency = require('../../middleware/idempotency');
const { runWithTenant } = require('../../utils/tenantContext');
const { sendInternalError, logServerError } = require('../../utils/sendInternalError');
const logger = require('../../utils/logger');

// The OAuth callback is answered in the popup window the CRM opened, so both the
// success and the failure branch must render a page. sendInternalError writes
// JSON, which would leave the user staring at a raw object with no way to close
// the window.
function popupPage({ ok, heading, message }) {
  const accent = ok ? '#4caf50' : '#d93025';
  return `<!doctype html>
<html>
  <body style="font-family: sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; background-color: #f0f2f5; margin: 0;">
    <div style="background: white; padding: 40px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); text-align: center;">
      <div style="color: ${accent}; font-size: 48px; margin-bottom: 16px;">${ok ? '✓' : '!'}</div>
      <h1 style="margin: 0 0 10px 0; color: #1c1e21;">${heading}</h1>
      <p style="color: #606770; margin-bottom: 20px;">${message}</p>
      <button onclick="window.close()" style="background: #1877f2; color: white; border: none; padding: 10px 20px; border-radius: 4px; font-weight: bold; cursor: pointer;">Close Window</button>
    </div>
  </body>
</html>`;
}
// Native global fetch will be used (Node 18+)

// Helper: check if meta configuration is present
const getMetaConfig = () => {
  return {
    appId: process.env.META_APP_ID,
    appSecret: process.env.META_APP_SECRET,
    redirectUri: process.env.META_REDIRECT_URI || 'http://localhost:5000/api/social/callback'
  };
};

// 1. GET /api/social/auth-url -> Get OAuth URL
router.get('/auth-url', authorize('campaign:edit'), (req, res) => {
  const { appId, redirectUri } = getMetaConfig();
  if (!appId) {
    return res.status(400).json({ 
      error: 'Meta Developer App configuration is missing on the server. Please add META_APP_ID and META_APP_SECRET to your .env file.' 
    });
  }

  const scope = 'pages_manage_posts,pages_read_engagement,instagram_basic,instagram_content_publish,pages_show_list';
  const state = jwt.sign({ purpose: 'meta_oauth', firmId: req.user.firmId, userId: req.user.id }, config.jwtSecret, { expiresIn: '10m' });
  const fbAuthUrl = `https://www.facebook.com/v18.0/dialog/oauth?client_id=${appId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${scope}&response_type=code&state=${encodeURIComponent(state)}`;
  
  res.json({ url: fbAuthUrl });
});

// 2. GET /api/social/callback -> Handles callback and token exchange
router.get('/callback', async (req, res) => {
  const { code, state } = req.query;
  const { appId, appSecret, redirectUri } = getMetaConfig();

  if (!code || !state) {
    return res.status(400).send(popupPage({
      ok: false,
      heading: 'Linking cancelled',
      message: 'The authorisation code or OAuth state is missing. Start again from the CRM.',
    }));
  }

  try {
    let oauthState;
    try { oauthState = jwt.verify(String(state), config.jwtSecret); } catch {
      return res.status(400).send(popupPage({
        ok: false,
        heading: 'Linking expired',
        message: 'This authorisation link is invalid or has expired. Start again from the CRM.',
      }));
    }
    if (oauthState.purpose !== 'meta_oauth' || !oauthState.firmId) {
      return res.status(400).send(popupPage({
        ok: false,
        heading: 'Linking expired',
        message: 'This authorisation link is invalid or has expired. Start again from the CRM.',
      }));
    }

    return await runWithTenant({ firmId: String(oauthState.firmId), oauthUserId: String(oauthState.userId || '') }, async () => {
    // A. Exchange code for User Access Token
    const tokenUrl = `https://graph.facebook.com/v18.0/oauth/access_token?client_id=${appId}&redirect_uri=${encodeURIComponent(redirectUri)}&client_secret=${appSecret}&code=${code}`;
    const tokenRes = await fetch(tokenUrl);
    const tokenData = await tokenRes.json();

    if (tokenData.error) {
      throw new Error(tokenData.error.message || 'Failed token exchange');
    }

    const userAccessToken = tokenData.access_token;

    // B. Get User Pages (Long-Lived Page Access Tokens)
    const pagesUrl = `https://graph.facebook.com/v18.0/me/accounts?access_token=${userAccessToken}`;
    const pagesRes = await fetch(pagesUrl);
    const pagesData = await pagesRes.json();

    if (pagesData.error) {
      throw new Error(pagesData.error.message || 'Failed to fetch pages');
    }

    const pages = pagesData.data || [];
    let savedCount = 0;

    for (const page of pages) {
      // Save/Update Page integration
      await SocialIntegration.findOneAndUpdate(
        { platform: 'facebook', accountId: page.id },
        {
          accountName: page.name,
          accessToken: page.access_token,
          followersCount: 'Connected',
          isActive: true
        },
        { upsert: true, returnDocument: 'after' }
      );
      savedCount++;

      // C. Optional: Find Instagram Business Account linked to this Facebook Page
      const igUrl = `https://graph.facebook.com/v18.0/${page.id}?fields=instagram_business_account&access_token=${page.access_token}`;
      const igRes = await fetch(igUrl);
      const igData = await igRes.json();

      if (igData.instagram_business_account) {
        const igAccount = igData.instagram_business_account;
        // Save Instagram integration using the same page token (which grants access to both)
        await SocialIntegration.findOneAndUpdate(
          { platform: 'instagram', accountId: igAccount.id },
          {
            accountName: `${page.name} (Instagram)`,
            accessToken: page.access_token,
            followersCount: 'Connected',
            isActive: true
          },
          { upsert: true, returnDocument: 'after' }
        );
        savedCount++;
      }
    }

    res.send(popupPage({
      ok: true,
      heading: 'Linked Successfully!',
      message: `Successfully linked ${savedCount} Meta Page(s)/Handle(s) to your CRM.`,
    }));
    });
  } catch (error) {
    logger.error('Meta OAuth Error:', error.message);
    logServerError(error, req);
    // The provider redirected a browser here, so the body has to be the popup
    // page: sendInternalError would hand the user raw JSON in a popup window.
    res.status(500).send(popupPage({
      ok: false,
      heading: 'Linking failed',
      message: 'Authentication failed. Please retry from the CRM and check the server log for details.',
    }));
  }
});

// 3. GET /api/social/accounts -> List active integrated social profiles
router.get('/accounts', authorize('campaign:view'), async (req, res) => {
  try {
    const integrations = await SocialIntegration.find({ isActive: true }).select('-accessToken');
    res.json(integrations);
  } catch (error) {
    sendInternalError(error, req, res);
  }
});

// 4. DELETE /api/social/accounts/:id -> Disconnect an integration
router.delete('/accounts/:id', authorize('campaign:edit'), idempotency, async (req, res) => {
  try {
    await SocialIntegration.findOneAndDelete({ _id: { $eq: req.params.id } });
    res.json({ message: 'Account disconnected successfully' });
  } catch (error) {
    sendInternalError(error, req, res);
  }
});

// 5. POST /api/social/publish -> Publish post to Facebook / Instagram
router.post('/publish', authorize('campaign:publish'), idempotency, validate(socialSchemas.publish), async (req, res) => {
  const { platforms, text, imageUrl } = req.body;

  if (!text) {
    return res.status(400).json({ error: 'Post copy/text is required' });
  }

  const results = [];
  const errors = [];

  try {
    for (const platform of platforms) {
      const integration = await SocialIntegration.findOne({ platform: { $eq: platform }, isActive: true });

      if (!integration) {
        errors.push({ platform, error: 'Integration token is missing or not active.' });
        continue;
      }

      if (platform === 'facebook') {
        // A. Post to Facebook Page feed
        const postUrl = `https://graph.facebook.com/v18.0/${integration.accountId}/feed`;
        const payload = {
          message: text,
          access_token: integration.accessToken
        };
        if (imageUrl) {
          payload.link = imageUrl;
        }

        const fbRes = await fetch(postUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const fbData = await fbRes.json();

        if (fbData.error) {
          errors.push({ platform, error: fbData.error.message });
        } else {
          results.push({ platform, id: fbData.id, link: `https://facebook.com/${fbData.id}` });
        }
      } else if (platform === 'instagram') {
        // B. Publish to Instagram
        if (!imageUrl) {
          errors.push({ platform, error: 'Instagram posts require an image URL' });
          continue;
        }

        // Step 1: Upload media container
        const mediaUrl = `https://graph.facebook.com/v18.0/${integration.accountId}/media`;
        const mediaRes = await fetch(mediaUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_url: imageUrl,
            caption: text,
            access_token: integration.accessToken
          })
        });
        const mediaData = await mediaRes.json();

        if (mediaData.error) {
          errors.push({ platform, error: mediaData.error.message });
          continue;
        }

        // Step 2: Publish the media container
        const publishUrl = `https://graph.facebook.com/v18.0/${integration.accountId}/media_publish`;
        const publishRes = await fetch(publishUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            creation_id: mediaData.id,
            access_token: integration.accessToken
          })
        });
        const publishData = await publishRes.json();

        if (publishData.error) {
          errors.push({ platform, error: publishData.error.message });
        } else {
          results.push({ platform, id: publishData.id });
        }
      } else {
        // Fallback for mocked integrations
        results.push({ platform, status: 'not_connected', message: `No live ${platform} integration is configured; publish was not attempted.` });
      }
    }

    res.json({ results, errors });
  } catch (error) {
    sendInternalError(error, req, res);
  }
});

module.exports = router;
