// utils/faceQuality.js
// NOTE: ตอนนี้เป็น mock ให้ผ่านเกือบทุกเคส
// ถ้าคุณต่อกับ model จริง ให้แก้ในไฟล์นี้

export function analyzeImageQuality(buffer) {
  // buffer = รูปที่อัปโหลด (แบบ memoryStorage ของ multer)
  // ตรงนี้สมมติว่าตรวจแล้ว “โอเค”
  const faceConfidence = 0.95;
  const brightness = 0.7;
  const sharpness = 0.8;
  const isColor = true;

  const reasons = [];

  // ตัวอย่าง rule (ตอนใช้ model จริงค่อยปรับ)
  if (faceConfidence < 0.6) {
    reasons.push("NO_FACE");
  }
  if (brightness < 0.3) {
    reasons.push("TOO_DARK");
  }
  if (brightness > 0.9) {
    reasons.push("TOO_BRIGHT");
  }
  if (sharpness < 0.3) {
    reasons.push("TOO_BLURRY");
  }
  if (!isColor) {
    reasons.push("NOT_COLOR");
  }

  const ok = reasons.length === 0;

  return {
    ok,
    reasons,
    score: {
      faceConfidence,
      brightness,
      sharpness,
      isColor,
    },
  };
}
