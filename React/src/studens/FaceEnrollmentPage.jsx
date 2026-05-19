// src/FaceEnrollPage.jsx
import React, { useState } from "react";
import "bootstrap/dist/css/bootstrap.min.css";
import axios from "../axiosConfig";
import Navbar from "./Navbar";
import { Upload, CheckCircle, XCircle, Camera, AlertCircle } from 'lucide-react';
import heic2any from "heic2any";
const initialSlot = {
    file: null,
    previewUrl: "",
    status: "idle", // idle | uploading | ok | error
    message: "",
    quality: null, // จาก API
};

const FaceEnrollPage = () => {
    const [slots, setSlots] = useState([
        { ...initialSlot },
        { ...initialSlot },
        { ...initialSlot },
    ]);

    const [submitting, setSubmitting] = useState(false);
    const [submitMessage, setSubmitMessage] = useState(null);
    const currentUser = JSON.parse(localStorage.getItem("user"));

    const canSubmit =
        slots.every((s) => s.status === "ok" && s.file) && !submitting;

    // แปล reason จาก backend เป็นข้อความภาษาไทย
    const translateReason = (reason) => {
        switch (reason) {
            case "NO_FACE":
            case "NO_FACE_EMBED_FAIL":
                return "ไม่พบใบหน้าชัดเจนในรูปนี้";
            case "TOO_DARK":
                return "ภาพมืดเกินไป";
            case "TOO_BRIGHT":
                return "ภาพสว่างเกินไป";
            case "TOO_BLURRY":
                return "ภาพเบลอเกินไป";
            case "NOT_COLOR":
                return "ภาพไม่ใช่ภาพสี";
            default:
                return reason;
        }
    };


    const preprocessImage = (file, maxSize = 640) => {
        return new Promise((resolve, reject) => {
            if (!file.type.startsWith("image/")) {
                return reject(new Error("ไฟล์นี้ไม่ใช่รูปภาพที่รองรับ"));
            }

            const reader = new FileReader();

            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    let { width, height } = img;

                    const maxDim = Math.max(width, height);
                    if (maxDim > maxSize) {
                        const scale = maxSize / maxDim;
                        width = Math.round(width * scale);
                        height = Math.round(height * scale);
                    }

                    const canvas = document.createElement("canvas");
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext("2d");

                    ctx.clearRect(0, 0, width, height);
                    ctx.drawImage(img, 0, 0, width, height);

                    canvas.toBlob(
                        (blob) => {
                            if (!blob) {
                                return reject(new Error("ไม่สามารถแปลงรูปภาพได้"));
                            }

                            const ext = ".jpg";
                            const safeName =
                                (file.name ? file.name.split(".")[0] : "image") + ext;

                            const newFile = new File([blob], safeName, {
                                type: "image/jpeg",
                                lastModified: Date.now(),
                            });

                            resolve(newFile);
                        },
                        "image/jpeg",
                        0.9
                    );
                };

                img.onerror = () => {
                    reject(new Error("ไม่สามารถอ่านรูปภาพนี้ได้"));
                };

                img.src = e.target.result;
            };

            reader.onerror = () => {
                reject(new Error("อ่านไฟล์ไม่สำเร็จ"));
            };

            reader.readAsDataURL(file);
        });
    };

    const handleFileChange = async (index, event) => {
        let rawFile = event.target.files?.[0];
        if (!rawFile) return;

        // ---------------------------------------------------------
        // ส่วนที่เพิ่ม: ตรวจสอบและแปลง HEIC เป็น JPEG
        // ---------------------------------------------------------
        const isHeic =
            rawFile.type === "image/heic" ||
            rawFile.type === "image/heif" ||
            rawFile.name.toLowerCase().endsWith(".heic");

        if (isHeic) {
            // แจ้งสถานะว่ากำลังแปลงไฟล์ (เพราะ heic2any ใช้เวลาสักครู่)
            setSlots((prev) => {
                const copy = [...prev];
                copy[index] = {
                    ...copy[index],
                    file: null,
                    previewUrl: null, // หรือใส่ loading placeholder icon
                    status: "uploading", // ใช้สถานะนี้เพื่อให้ขึ้น Loading
                    message: "กำลังแปลงไฟล์ HEIC เป็น JPG...",
                    quality: null,
                };
                return copy;
            });

            try {
                // แปลง heic -> jpeg blob
                const convertedBlob = await heic2any({
                    blob: rawFile,
                    toType: "image/jpeg",
                    quality: 0.8, // ปรับคุณภาพได้ (0.1 - 1.0)
                });

                // heic2any อาจคืนค่าเป็น Array ถ้าเป็น heic แบบมีหลายรูป ให้เอาตัวแรก
                const resultBlob = Array.isArray(convertedBlob) ? convertedBlob[0] : convertedBlob;

                // สร้าง File object ใหม่ที่เป็น .jpg
                const newName = rawFile.name.replace(/\.(heic|HEIC)$/, ".jpg");
                rawFile = new File([resultBlob], newName, {
                    type: "image/jpeg",
                    lastModified: Date.now(),
                });

            } catch (err) {
                console.error("HEIC conversion error:", err);
                setSlots((prev) => {
                    const copy = [...prev];
                    copy[index] = {
                        ...copy[index],
                        status: "error",
                        message: "ไม่สามารถอ่านไฟล์ .heic นี้ได้",
                    };
                    return copy;
                });
                return; // จบการทำงานถ้าแปลงไม่ได้
            }
        }
        // ---------------------------------------------------------
        // จบส่วนแปลง HEIC (ตอนนี้ rawFile กลายเป็น .jpg แล้ว)
        // ---------------------------------------------------------

        // กันไฟล์ที่ไม่ใช่ image (เช็คซ้ำอีกทีเผื่อไฟล์อื่นหลุดมา)
        if (!rawFile.type.startsWith("image/")) {
            setSlots((prev) => {
                const copy = [...prev];
                copy[index] = {
                    ...copy[index],
                    file: null,
                    previewUrl: null,
                    status: "error",
                    message: "ไฟล์นี้ไม่ใช่รูปภาพ กรุณาเลือกรูปใหม่",
                    quality: null,
                };
                return copy;
            });
            return;
        }

        // preview ใช้ไฟล์ที่แปลงแล้ว (หรือไฟล์เดิมถ้าไม่ใช่ heic)
        const url = URL.createObjectURL(rawFile);

        setSlots((prev) => {
            const copy = [...prev];
            copy[index] = {
                ...copy[index],
                file: rawFile,
                previewUrl: url,
                status: "uploading",
                message: "กำลังตรวจสอบรูปภาพ...",
                quality: null,
            };
            return copy;
        });

        try {
            // 1) preprocess: resize (ใช้ rawFile ที่อาจจะผ่านการแปลง heic มาแล้ว)
            // preprocessImage ของคุณต้องรองรับ File Object ปกติ ซึ่งตอนนี้มันคือ .jpg แล้ว
            const processedFile = await preprocessImage(rawFile, 640);

            const formData = new FormData();
            formData.append("image", processedFile);

            // 2) เรียก Node -> Node ไปเรียก Python /api/face/validate
            const res = await axios.post("/face/validate-image", formData, {
                headers: { "Content-Type": "multipart/form-data" },
            });

            const data = res.data?.data || res.data;
            const ok = data.ok;
            const reasons = data.reasons || [];
            const score = data.score || null;

            setSlots((prev) => {
                const copy = [...prev];
                copy[index] = {
                    ...copy[index],
                    // ใช้ processedFile เพื่อส่งข้อมูลที่ resize แล้วไปบันทึกจริง
                    file: processedFile,
                    status: ok ? "ok" : "error",
                    message: ok
                        ? "รูปนี้ผ่านเกณฑ์แล้ว ✔"
                        : reasons.map(translateReason).join(" • "),
                    quality: score,
                };
                return copy;
            });
        } catch (err) {
            console.error("validate-image error:", err);

            const msg =
                err.message ||
                err.response?.data?.message ||
                "ตรวจสอบรูปภาพไม่สำเร็จ กรุณาลองใหม่อีกครั้ง";

            setSlots((prev) => {
                const copy = [...prev];
                copy[index] = {
                    ...copy[index],
                    status: "error",
                    message: msg,
                    quality: null,
                };
                return copy;
            });
        }
    };
    const handleSubmit = async () => {
        if (!canSubmit) return;

        setSubmitting(true);
        setSubmitMessage(null);

        try {
            const formData = new FormData();

            // 1) preprocess รูปทุก slot (validate + resize -> 640px max)
            const processedFiles = [];
            for (const slot of slots) {
                if (!slot.file) {
                    throw new Error("มีช่องรูปยังไม่ถูกเลือกครบ 3 รูป");
                }

                const processed = await preprocessImage(slot.file, 640);
                processedFiles.push(processed);
            }

            // 2) append ไฟล์ที่ผ่านการ preprocess แล้วเท่านั้น
            processedFiles.forEach((file) => {
                formData.append("images", file);
            });

            // ถ้าจะส่ง userId ไปด้วย
            // const currentUser = JSON.parse(localStorage.getItem("user"));
            // if (currentUser?.user_id) {
            //   formData.append("userId", currentUser.user_id);
            // }

            const res = await axios.post("/face/register", formData, {
                headers: { "Content-Type": "multipart/form-data" },
            });

            const data = res.data?.data || res.data;

            setSubmitMessage({
                type: "success",
                text:
                    res.data?.message ||
                    "ลงทะเบียนใบหน้าเรียบร้อยแล้ว ระบบได้เก็บข้อมูลคุณลักษณะใบหน้าแล้ว",
                payload: data,
            });

            console.log("register-face response:", data);

            // ถ้าอยาก reset ช่อง:
            // setSlots([{...initialSlot}, {...initialSlot}, {...initialSlot}]);
        } catch (err) {
            console.error("register-face error:", err);
            setSubmitMessage({
                type: "error",
                text:
                    err.message ||
                    err.response?.data?.message ||
                    "ไม่สามารถบันทึกใบหน้าได้ กรุณาลองใหม่อีกครั้ง",
            });
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="d-flex" style={{ minHeight: '100vh', background: '#f8f9fa' }}>
            {/* Sidebar Space */}
            <Navbar />

            {/* Main Content */}
            <div className="flex-grow-1" style={{ background: '#ffffff' }}>
                <div className="container-fluid" style={{ maxWidth: '1400px', padding: '24px' }}>
                    {/* Header Card */}
                    <div className="card border-0 mb-4" style={{
                        borderRadius: '16px',
                        background: '#ffffff',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.08)'
                    }}>
                        <div className="card-body p-4 p-md-4">
                            <div className="d-flex align-items-start mb-3">
                                <div className="p-3 rounded-circle" style={{
                                    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                                    marginRight: '16px'
                                }}>
                                    <Camera size={28} color="white" />
                                </div>
                                <div className="flex-grow-1">
                                    <h2 className="fw-bold mb-2" style={{
                                        fontSize: 'clamp(1.5rem, 4vw, 2rem)',
                                        background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                                        WebkitBackgroundClip: 'text',
                                        WebkitTextFillColor: 'transparent',
                                        backgroundClip: 'text'
                                    }}>
                                        ลงทะเบียนใบหน้าสำหรับเช็คชื่อ
                                    </h2>
                                    <p className="text-muted mb-0" style={{ fontSize: 'clamp(0.875rem, 2vw, 1rem)' }}>
                                        กรุณาอัปโหลดรูปใบหน้าที่ชัดเจน 3 รูป ภาพสี แสงเพียงพอ และเห็นใบหน้าตรง ๆ
                                    </p>
                                </div>
                            </div>

                            {/* Alert Message */}
                            {submitMessage && (
                                <div
                                    className={`alert d-flex align-items-center ${submitMessage.type === 'success' ? 'alert-success' : 'alert-danger'}`}
                                    style={{
                                        borderRadius: '12px',
                                        border: 'none',
                                        fontSize: 'clamp(0.875rem, 2vw, 1rem)'
                                    }}
                                >
                                    {submitMessage.type === 'success' ? (
                                        <CheckCircle size={20} className="me-2" />
                                    ) : (
                                        <AlertCircle size={20} className="me-2" />
                                    )}
                                    {submitMessage.text}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Upload Slots */}
                    <div className="row g-3 g-md-4 mb-4">
                        {slots.map((slot, index) => (
                            <div key={index} className="col-12 col-md-6 col-lg-4">
                                <div className="card h-100 shadow-lg border-0" style={{
                                    borderRadius: '20px',
                                    transition: 'transform 0.3s ease, box-shadow 0.3s ease',
                                    background: 'rgba(255, 255, 255, 0.98)',
                                    overflow: 'hidden'
                                }}
                                    onMouseEnter={(e) => {
                                        e.currentTarget.style.transform = 'translateY(-5px)';
                                        e.currentTarget.style.boxShadow = '0 20px 40px rgba(0,0,0,0.15)';
                                    }}
                                    onMouseLeave={(e) => {
                                        e.currentTarget.style.transform = 'translateY(0)';
                                        e.currentTarget.style.boxShadow = '0 10px 30px rgba(0,0,0,0.1)';
                                    }}>
                                    <div className="card-body p-4">
                                        {/* Header */}
                                        <div className="d-flex align-items-center justify-content-between mb-3">
                                            <h6 className="fw-bold mb-0" style={{
                                                fontSize: 'clamp(1rem, 2.5vw, 1.125rem)',
                                                color: '#667eea'
                                            }}>
                                                รูปที่ {index + 1}
                                            </h6>
                                            <span className="badge" style={{
                                                background: slot.status === 'ok' ? '#10b981' :
                                                    slot.status === 'error' ? '#ef4444' :
                                                        slot.status === 'uploading' ? '#f59e0b' : '#e5e7eb',
                                                color: slot.status === 'idle' ? '#6b7280' : 'white',
                                                padding: '6px 12px',
                                                borderRadius: '20px',
                                                fontSize: '0.75rem',
                                                fontWeight: '600'
                                            }}>
                                                {slot.status === 'ok' ? 'ผ่าน' :
                                                    slot.status === 'error' ? 'ไม่ผ่าน' :
                                                        slot.status === 'uploading' ? 'กำลังตรวจสอบ' : 'รอดำเนินการ'}
                                            </span>
                                        </div>

                                        <p className="text-muted mb-3" style={{ fontSize: 'clamp(0.75rem, 1.8vw, 0.875rem)' }}>
                                            หันหน้าตรง • แสงเพียงพอ • ไม่ใส่หมวก
                                        </p>

                                        {/* Image Preview */}
                                        <div className="mb-3 position-relative" style={{ borderRadius: '16px', overflow: 'hidden' }}>
                                            {slot.previewUrl ? (
                                                <div className="position-relative">
                                                    <img
                                                        src={slot.previewUrl}
                                                        alt={`preview-${index}`}
                                                        className="w-100"
                                                        style={{
                                                            height: '240px',
                                                            objectFit: 'cover',
                                                            display: 'block'
                                                        }}
                                                    />
                                                    {slot.status === 'ok' && (
                                                        <div className="position-absolute top-0 end-0 m-3">
                                                            <div className="rounded-circle p-2" style={{ background: '#10b981' }}>
                                                                <CheckCircle size={20} color="white" />
                                                            </div>
                                                        </div>
                                                    )}
                                                    {slot.status === 'error' && (
                                                        <div className="position-absolute top-0 end-0 m-3">
                                                            <div className="rounded-circle p-2" style={{ background: '#ef4444' }}>
                                                                <XCircle size={20} color="white" />
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <label
                                                    className="d-flex align-items-center justify-content-center w-100"
                                                    style={{
                                                        height: '240px',
                                                        border: '3px dashed #d1d5db',
                                                        borderRadius: '16px',
                                                        cursor: 'pointer',
                                                        background: '#f9fafb',
                                                        transition: 'all 0.3s ease'
                                                    }}
                                                    onMouseEnter={(e) => {
                                                        e.currentTarget.style.borderColor = '#667eea';
                                                        e.currentTarget.style.background = '#f5f3ff';
                                                    }}
                                                    onMouseLeave={(e) => {
                                                        e.currentTarget.style.borderColor = '#d1d5db';
                                                        e.currentTarget.style.background = '#f9fafb';
                                                    }}
                                                >
                                                    <div className="text-center">
                                                        <Upload size={40} color="#9ca3af" style={{ marginBottom: '12px' }} />
                                                        <div className="text-muted" style={{ fontSize: 'clamp(0.875rem, 2vw, 1rem)' }}>
                                                            <span className="d-none d-sm-inline">คลิกเพื่อ</span>เลือกรูปภาพ
                                                        </div>
                                                    </div>
                                                </label>
                                            )}
                                        </div>

                                        {/* File Input */}
                                        <input
                                            type="file"
                                            accept="image/*"
                                            className="form-control mb-3"
                                            onChange={(e) => handleFileChange(index, e)}
                                            style={{
                                                borderRadius: '12px',
                                                border: '2px solid #e5e7eb',
                                                padding: '10px',
                                                fontSize: 'clamp(0.875rem, 2vw, 1rem)'
                                            }}
                                        />

                                        {/* Status Message */}
                                        {slot.status === 'uploading' && (
                                            <div className="d-flex align-items-center text-warning" style={{ fontSize: 'clamp(0.875rem, 2vw, 1rem)' }}>
                                                <span className="spinner-border spinner-border-sm me-2" />
                                                กำลังตรวจสอบรูปภาพ...
                                            </div>
                                        )}
                                        {slot.status === 'ok' && (
                                            <div className="text-success fw-semibold" style={{ fontSize: 'clamp(0.875rem, 2vw, 1rem)' }}>
                                                <CheckCircle size={18} className="me-2" style={{ display: 'inline' }} />
                                                {slot.message || 'รูปนี้ผ่านเกณฑ์แล้ว'}
                                            </div>
                                        )}
                                        {slot.status === 'error' && (
                                            <div className="text-danger fw-semibold" style={{ fontSize: 'clamp(0.875rem, 2vw, 1rem)' }}>
                                                <XCircle size={18} className="me-2" style={{ display: 'inline' }} />
                                                {slot.message || 'รูปนี้ไม่ผ่านเกณฑ์'}
                                            </div>
                                        )}

                                        {/* Quality Info */}
                                        {slot.quality && slot.status === 'ok' && (
                                            <div className="mt-3 p-3" style={{
                                                background: '#f0fdf4',
                                                borderRadius: '12px',
                                                fontSize: 'clamp(0.75rem, 1.8vw, 0.875rem)'
                                            }}>
                                                <div className="row g-2">
                                                    <div className="col-6">
                                                        <div className="text-muted">ความมั่นใจ</div>
                                                        <div className="fw-semibold text-success">
                                                            {(slot.quality.face_confidence * 100).toFixed(0)}%
                                                        </div>
                                                    </div>
                                                    <div className="col-6">
                                                        <div className="text-muted">ความสว่าง</div>
                                                        <div className="fw-semibold text-success">
                                                            {slot.quality.brightness.toFixed(0)}
                                                        </div>
                                                    </div>
                                                    <div className="col-6">
                                                        <div className="text-muted">ความคมชัด</div>
                                                        <div className="fw-semibold text-success">
                                                            {slot.quality.sharpness.toFixed(0)}
                                                        </div>
                                                    </div>
                                                    <div className="col-6">
                                                        <div className="text-muted">ประเภท</div>
                                                        <div className="fw-semibold text-success">
                                                            {slot.quality.is_color ? 'ภาพสี' : 'ขาวดำ'}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Submit Button */}
                    <div className="d-flex justify-content-center justify-content-md-end">
                        <button
                            className="btn btn-lg shadow-lg w-100 w-md-auto"
                            onClick={handleSubmit}
                            disabled={!canSubmit}
                            style={{
                                background: canSubmit
                                    ? 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)'
                                    : '#e5e7eb',
                                color: canSubmit ? 'white' : '#9ca3af',
                                border: 'none',
                                borderRadius: '16px',
                                padding: '16px 48px',
                                fontSize: 'clamp(1rem, 2.5vw, 1.125rem)',
                                fontWeight: '600',
                                transition: 'all 0.3s ease',
                                maxWidth: '400px',
                                cursor: canSubmit ? 'pointer' : 'not-allowed'
                            }}
                            onMouseEnter={(e) => {
                                if (canSubmit) {
                                    e.currentTarget.style.transform = 'translateY(-2px)';
                                    e.currentTarget.style.boxShadow = '0 15px 35px rgba(102, 126, 234, 0.4)';
                                }
                            }}
                            onMouseLeave={(e) => {
                                if (canSubmit) {
                                    e.currentTarget.style.transform = 'translateY(0)';
                                    e.currentTarget.style.boxShadow = '0 10px 25px rgba(0,0,0,0.1)';
                                }
                            }}
                        >
                            {submitting ? (
                                <>
                                    <span className="spinner-border spinner-border-sm me-2" />
                                    กำลังบันทึกใบหน้า...
                                </>
                            ) : (
                                <>
                                    <CheckCircle size={20} className="me-2" style={{ display: 'inline' }} />
                                    บันทึกใบหน้า
                                </>
                            )}
                        </button>
                    </div>

                    {/* Help Text */}
                    <div className="text-center mt-4">
                        <p className="text-white-50 mb-0" style={{ fontSize: 'clamp(0.875rem, 2vw, 1rem)' }}>
                            หากมีปัญหาในการอัปโหลด กรุณาติดต่อเจ้าหน้าที่
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default FaceEnrollPage;
