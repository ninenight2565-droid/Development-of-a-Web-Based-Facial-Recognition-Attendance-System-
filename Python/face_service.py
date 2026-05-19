from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional

import numpy as np
import cv2

import insightface
from insightface.app import FaceAnalysis
import onnxruntime as ort


# -----------------------------
#   FastAPI App
# -----------------------------
app = FastAPI(title="Face Service (FastAPI + InsightFace + OpenCV)")

# CORS – ปรับ origin ตามจริงถ้าใช้กับโปรดักชัน
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],   # แนะนำให้ระบุโดเมนจริงตอนโปรดักชัน
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class VectorResponse(BaseModel):
    ok: bool
    embedding: Optional[List[float]] = None
    message: str
# -----------------------------
#   Global Model (InsightFace)
# -----------------------------
face_app: FaceAnalysis | None = None


def init_face_app():
    """
    โหลดโมเดล InsightFace + ONNX Runtime (พยายามใช้ GPU ก่อน)
    เรียกตอน startup ของ FastAPI
    """
    global face_app

    # ลิสต์ provider ที่ ONNX Runtime มี
    print("Available ONNX Runtime providers:", ort.get_available_providers())

    # ลองใช้ CUDA ก่อน แล้ว fallback เป็น CPU
    providers = []
    if "CUDAExecutionProvider" in ort.get_available_providers():
        providers.append("CUDAExecutionProvider")
    providers.append("CPUExecutionProvider")

    print("Using providers:", providers)

    # name="buffalo_l" เป็นโมเดล face recognition/analysis ที่นิยมใช้
    face_app = FaceAnalysis(
        name="buffalo_l",
        providers=providers,
    )
    # ctx_id=0 หมายถึงใช้ GPU ตัวแรก (ถ้าใช้ CPU-only ให้ ctx_id=-1)
    face_app.prepare(ctx_id=0, det_size=(640, 640))
    print("FaceAnalysis model loaded")


@app.on_event("startup")
def on_startup():
    init_face_app()


# -----------------------------
#   Pydantic Models
# -----------------------------
class QualityScore(BaseModel):
    face_confidence: float
    brightness: float
    sharpness: float
    is_color: bool


class QualityResult(BaseModel):
    ok: bool
    reasons: List[str]
    score: QualityScore


class EnrollImageQuality(BaseModel):
    index: int
    ok: bool
    reasons: List[str]
    score: QualityScore


class EnrollResponse(BaseModel):
    ok: bool
    embedding: Optional[List[float]] = None
    image_qualities: List[EnrollImageQuality]


# -----------------------------
#   Helper Functions
# -----------------------------
def read_image_to_bgr(file_bytes: bytes) -> np.ndarray:
    """
    แปลง bytes → OpenCV BGR image
    """
    nparr = np.frombuffer(file_bytes, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("ไม่สามารถอ่านไฟล์ภาพได้")
    return img


def analyze_quality(img_bgr: np.ndarray) -> QualityResult:
    """
    วิเคราะห์คุณภาพภาพ:
      - มีใบหน้าชัดไหม (InsightFace)
      - ความสว่าง (brightness)
      - ความคมชัด (sharpness)
      - เป็นภาพสีหรือเปล่า (is_color)
    """
    if face_app is None:
        raise RuntimeError("FaceAnalysis ยังไม่ได้ถูก initialised")

    reasons: List[str] = []

    # 1) ตรวจใบหน้าด้วย InsightFace
    faces = face_app.get(img_bgr)
    if len(faces) == 0:
        reasons.append("NO_FACE")
        best_conf = 0.0
    else:
        # เลือกใบหน้าที่พื้นที่ bounding box ใหญ่สุด
        def face_area(face):
            box = face.bbox  # [x1, y1, x2, y2]
            return (box[2] - box[0]) * (box[3] - box[1])

        best_face = max(faces, key=face_area)
        best_conf = float(best_face.det_score)

        # กำหนด threshold confidence
        if best_conf < 0.7:
            reasons.append("NO_FACE")

    # 2) ความสว่าง (brightness) จากช่อง V ของ HSV
    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
    v_channel = hsv[:, :, 2]
    brightness = float(v_channel.mean() / 255.0)  # 0.0 - 1.0

    # ช่วงที่ถือว่าโอเค 0.3 - 0.85 (ปรับได้)
    if brightness < 0.3:
        reasons.append("TOO_DARK")
    elif brightness > 0.85:
        reasons.append("TOO_BRIGHT")

    # 3) ความคมชัด (sharpness) ด้วย variance of Laplacian
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    lap = cv2.Laplacian(gray, cv2.CV_64F)
    sharpness = float(lap.var())

    # threshold ความคม (ปรับตาม use case)
    if sharpness < 50.0:
        reasons.append("TOO_BLURRY")

    # 4) ตรวจว่าเป็นภาพสีไหม (ดู mean saturation)
    s_channel = hsv[:, :, 1]
    mean_s = float(s_channel.mean() / 255.0)
    is_color = mean_s > 0.05  # ถ้า S ต่ำมากจะเป็นภาพโทนเทา/ขาวดำ

    if not is_color:
        reasons.append("NOT_COLOR")

    ok = len(reasons) == 0

    score = QualityScore(
        face_confidence=best_conf,
        brightness=brightness,
        sharpness=sharpness,
        is_color=is_color,
    )

    return QualityResult(ok=ok, reasons=reasons, score=score)


def extract_face_embedding(img_bgr: np.ndarray) -> Optional[np.ndarray]:
    """
    ดึง embedding ของใบหน้า (เลือกหน้าใหญ่สุด)
    คืน np.ndarray (vector) หรือ None ถ้าไม่เจอหน้า
    """
    if face_app is None:
        raise RuntimeError("FaceAnalysis ยังไม่ได้ถูก initialised")

    faces = face_app.get(img_bgr)
    if len(faces) == 0:
        return None

    def face_area(face):
        box = face.bbox
        return (box[2] - box[0]) * (box[3] - box[1])

    best_face = max(faces, key=face_area)
    emb = best_face.normed_embedding  # ส่วนใหญ่ insightface มี normed_embedding
    if emb is None:
        return None

    return np.array(emb, dtype=np.float32)


def l2_normalize(v, eps: float = 1e-12) -> np.ndarray:
    """
    Normalize เวกเตอร์ให้มี norm = 1
    ถ้า norm เล็กมากจะคืนค่าเดิม (กันหาร 0)
    """
    v = np.asarray(v, dtype=np.float32).reshape(-1)  # บังคับให้เป็น 1D
    norm = np.linalg.norm(v)
    if norm < eps:
        return v
    return v / norm


# -----------------------------
#   API: /api/face/quality
# -----------------------------
@app.post("/api/face/quality", response_model=QualityResult)
async def api_face_quality(image: UploadFile = File(...)):
    """
    ตรวจรูปทีละใบ:
      - มีใบหน้าไหม
      - แสงโอไหม
      - คมไหม
      - เป็นภาพสีไหม
    ใช้ตอน user อัปโหลดรูป 3 ช่อง (ตรวจแต่ละรูป)
    """
    if not image.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="ไฟล์ต้องเป็นรูปภาพเท่านั้น")

    file_bytes = await image.read()

    try:
        img_bgr = read_image_to_bgr(file_bytes)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    result = analyze_quality(img_bgr)
    return result


# -----------------------------
#   API: /api/face/enroll
# -----------------------------
@app.post("/api/face/enroll", response_model=EnrollResponse)
async def api_face_enroll(images: List[UploadFile] = File(...)):
    """
    รับภาพ 3 ใบเพื่อลงทะเบียนใบหน้า:
      1) ตรวจคุณภาพทีละรูป (quality)
      2) ถ้ารูปไหนไม่ผ่าน -> ok=false (ไม่สร้าง embedding)
      3) ถ้าทุกใบผ่าน -> สกัด embedding จากทุกใบ
         แล้วเฉลี่ย + normalize เป็น embedding เดียว
    """
    if len(images) != 3:
        raise HTTPException(status_code=400, detail="ต้องอัปโหลดรูปจำนวน 3 รูป")

    qualities: List[EnrollImageQuality] = []
    embeddings: List[np.ndarray] = []

    for idx, upload in enumerate(images):
        if not upload.content_type.startswith("image/"):
            raise HTTPException(status_code=400, detail=f"ไฟล์ที่ {idx} ไม่ใช่รูปภาพ")

        file_bytes = await upload.read()

        try:
            img_bgr = read_image_to_bgr(file_bytes)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=f"ไฟล์ที่ {idx}: {str(e)}")

        q = analyze_quality(img_bgr)

        qualities.append(
            EnrollImageQuality(
                index=idx,
                ok=q.ok,
                reasons=q.reasons,
                score=q.score,
            )
        )

        # เฉพาะรูปที่ผ่าน quality เท่านั้นที่จะสกัด embedding
        if q.ok:
            emb = extract_face_embedding(img_bgr)
            if emb is not None:
                embeddings.append(emb)
            else:
                # ถ้าสกัด embedding ไม่ได้ แม้ quality ผ่าน -> ถือว่า fail
                qualities[-1].ok = False
                qualities[-1].reasons.append("NO_FACE_EMBED_FAIL")

    any_bad = any(not q.ok for q in qualities)

    # ถ้ามีรูปไหนไม่ผ่าน หรือไม่มี embedding เลย -> ไม่ลงทะเบียน
    if any_bad or len(embeddings) == 0:
        return EnrollResponse(
            ok=False,
            embedding=None,
            image_qualities=qualities,
        )

    # รวม embedding (เฉลี่ย + normalize)
    avg_emb = np.mean(embeddings, axis=0)
    avg_emb = l2_normalize(avg_emb)

    emb_list = avg_emb.astype(float).tolist()

    return EnrollResponse(
        ok=True,
        embedding=emb_list,
        image_qualities=qualities,
    )

# -----------------------------
#   API: /api/face/vector
# -----------------------------
@app.post("/api/face/vector", response_model=VectorResponse)
async def api_face_vector(image: UploadFile = File(...)):
    """
    รับไฟล์ภาพ 1 ภาพ -> คืนค่า Face Embedding (Vector)
    เพื่อให้ Node.js นำไปตรวจสอบต่อ
    """

    # 1) ตรวจสอบประเภทไฟล์จาก content_type (กัน None)
    content_type = (image.content_type or "").lower()
    if not content_type.startswith("image/"):
        return VectorResponse(
            ok=False,
            embedding=None,
            message="ไฟล์ต้องเป็นรูปภาพเท่านั้น (image/*)",
        )

    # 2) อ่าน bytes แล้วแปลงเป็นรูป BGR (OpenCV)
    try:
        file_bytes = await image.read()
    except Exception as e:
        return VectorResponse(
            ok=False,
            embedding=None,
            message=f"ไม่สามารถอ่านไฟล์ได้: {str(e)}",
        )

    try:
        img_bgr = read_image_to_bgr(file_bytes)
    except Exception as e:
        return VectorResponse(
            ok=False,
            embedding=None,
            message=f"ไม่สามารถแปลงไฟล์เป็นรูปภาพได้: {str(e)}",
        )

    # 3) สกัด Face Embedding ด้วย helper เดิม
    #    extract_face_embedding ควร:
    #      - detect หน้า
    #      - เลือกหน้าเด่นสุด
    #      - คืน np.ndarray (d,) หรือ None
    emb = extract_face_embedding(img_bgr)

    if emb is None:
        return VectorResponse(
            ok=False,
            embedding=None,
            message="ไม่พบใบหน้าในภาพ หรือไม่สามารถสกัดคุณลักษณะใบหน้าได้",
        )

    # 4) บังคับให้เป็นเวกเตอร์ 1D float32 แล้ว normalize
    emb = np.asarray(emb, dtype=np.float32).reshape(-1)
    norm_emb = l2_normalize(emb)

    # 5) แปลงเป็น list เพื่อส่งกลับ JSON
    return VectorResponse(
        ok=True,
        embedding=norm_emb.astype(float).tolist(),
        message="สกัด Face Embedding สำเร็จ",
    )
# -----------------------------
#   MAIN (สำหรับรันด้วย python face_service.py)
# -----------------------------
if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "face_service:app",
        host="0.0.0.0",
        port=5001,
        reload=True,
    )
