// utils/imageNormalize.js
import fs from "fs";
import sharp from "sharp";

export const normalizeUploadedImage = async (file) => {
  const origMime = file.mimetype || "application/octet-stream";
  const origName = file.originalname || "image";

  // อ่าน buffer จาก multer (รองรับ memoryStorage หรือ diskStorage)
  const buffer =
    file.buffer ||
    (file.path ? fs.readFileSync(file.path) : null);

  if (!buffer) {
    throw new Error("ไม่พบข้อมูลไฟล์สำหรับแปลงภาพ");
  }

  const isHeic =
    origMime === "image/heic" ||
    origMime === "image/heif" ||
    /\.heic$/i.test(origName) ||
    /\.heif$/i.test(origName);

  // ถ้าไม่ใช่ HEIC → ส่งกลับดิบ ๆ เลย
  if (!isHeic) {
    return {
      buffer,
      filename: origName,
      mimetype: origMime,
    };
  }

  // ถ้าเป็น HEIC/HEIF → แปลงเป็น JPEG
  const jpegBuffer = await sharp(buffer).jpeg({ quality: 90 }).toBuffer();
  const baseName = origName.replace(/\.(heic|heif)$/i, "") || "image";

  return {
    buffer: jpegBuffer,
    filename: baseName + ".jpg",
    mimetype: "image/jpeg",
  };
};
