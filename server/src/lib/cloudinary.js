import crypto from 'node:crypto';

export function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET,
  );
}

export async function uploadBufferToCloudinary({ buffer, filename, mimeType, folder }) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    const err = new Error(
      'Cloudinary is not configured. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET to server/.env',
    );
    err.status = 503;
    throw err;
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const cleanFolder = folder || 'stockpilot/documents';
  const signString = `folder=${cleanFolder}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(signString).digest('hex');

  const form = new FormData();
  const blob = new Blob([buffer], { type: mimeType || 'application/octet-stream' });
  form.append('file', blob, filename || 'document.pdf');
  form.append('api_key', apiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', cleanFolder);
  form.append('signature', signature);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/auto/upload`, {
    method: 'POST',
    body: form,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.secure_url) {
    const err = new Error(data.error?.message || `Cloudinary upload failed (${response.status})`);
    err.status = 502;
    throw err;
  }

  return {
    secureUrl: data.secure_url,
    publicId: data.public_id || '',
    resourceType: data.resource_type || 'raw',
    bytes: data.bytes || buffer.length,
    format: data.format || '',
  };
}

export async function deleteFromCloudinary({ publicId, resourceType = 'image' }) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret || !publicId) return { skipped: true };

  const timestamp = Math.floor(Date.now() / 1000);
  const signString = `public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
  const signature = crypto.createHash('sha1').update(signString).digest('hex');

  for (const rType of [resourceType, 'image', 'raw'].filter((v, i, a) => v && a.indexOf(v) === i)) {
    try {
      const form = new FormData();
      form.append('public_id', publicId);
      form.append('api_key', apiKey);
      form.append('timestamp', String(timestamp));
      form.append('signature', signature);
      const resp = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${encodeURIComponent(rType)}/destroy`,
        { method: 'POST', body: form },
      );
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && (data.result === 'ok' || data.result === 'not found')) {
        return { ok: true, result: data.result };
      }
    } catch {
      // Best effort cleanup; never block document deletion
    }
  }
  return { ok: false };
}
