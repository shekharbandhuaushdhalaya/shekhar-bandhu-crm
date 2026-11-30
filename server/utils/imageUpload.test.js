const { getImageMimeType, isValidImageBuffer } = require('./imageUpload');
test('detects JPEG, PNG and WebP signatures', () => {
  expect(getImageMimeType(Buffer.from([0xff, 0xd8, 0xff, 0x00]))).toBe('image/jpeg');
  expect(getImageMimeType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
  const webp=Buffer.alloc(12); webp.write('RIFF',0,'ascii'); webp.write('WEBP',8,'ascii');
  expect(getImageMimeType(webp)).toBe('image/webp');
});
test('rejects unknown image bytes and MIME mismatches', () => {
  const jpeg=Buffer.from([0xff,0xd8,0xff,0x00]);
  expect(getImageMimeType(Buffer.from('not an image'))).toBeNull();
  expect(isValidImageBuffer(jpeg,'image/jpeg')).toBe(true);
  expect(isValidImageBuffer(jpeg,'image/png')).toBe(false);
});
