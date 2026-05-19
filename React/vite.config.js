import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // 1. ตั้งค่า host ให้เป็น 0.0.0.0 เพื่อให้เข้าถึงได้จากภายนอก
    host: '0.0.0.0', 

    // 2. อนุญาต host ภายนอกที่ Tunnel สร้างให้ (จำเป็นต้องมี * และชื่อโดเมน)
    allowedHosts: [
        '*', 
        'sakumuserver062.serveminecraft.net' // <-- ใส่ชื่อใหม่ที่ได้มา
    ]
  }
})  