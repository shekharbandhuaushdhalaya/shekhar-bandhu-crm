const { Readable } = require('stream');
const cloudinary = require('cloudinary').v2;
cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET });
function getImageMimeType(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))) return 'image/png';
  if (buffer.length >= 12 && buffer.toString('ascii',0,4) === 'RIFF' && buffer.toString('ascii',8,12) === 'WEBP') return 'image/webp';
  return null;
}
function isValidImageBuffer(buffer, declaredMimeType) { const detected=getImageMimeType(buffer); return Boolean(detected && detected===declaredMimeType); }
function uploadImageBuffer(buffer, folder) {
  return new Promise((resolve,reject)=>{
    if(!getImageMimeType(buffer)) return reject(new Error('Unsupported or invalid image content'));
    const stream=cloudinary.uploader.upload_stream({folder,resource_type:'image',allowed_formats:['jpg','jpeg','png','webp']},(error,result)=>{
      if(error) return reject(error);
      if(!result || !result.secure_url) return reject(new Error('Image upload did not return a secure URL'));
      resolve(result.secure_url);
    });
    Readable.from(buffer).pipe(stream);
  });
}
module.exports={getImageMimeType,isValidImageBuffer,uploadImageBuffer};
