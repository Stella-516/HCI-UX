// src/pages/PhotoFilter.jsx
import React, { useRef, useEffect, useState } from "react";
import "../styles/PhotoFilter.css";
import temiSpinner from "../assets/스피너/테미_스피너.png";

import filter1 from "../assets/photo/filter_overlay1.png";
import filter2 from "../assets/photo/filter_overlay2.png";
import filter3 from "../assets/photo/filter_overlay3.png";
import filter4 from "../assets/photo/우주필터.png";
import filter5 from "../assets/photo/트로피필터.png";

import { useNavigate } from "react-router-dom";

// 로컬 환경 감지
const isLocal = () => {
  const hostname = window.location.hostname;
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.startsWith("192.168.") ||
    hostname.startsWith("10.0.") ||
    import.meta.env.DEV
  );
};

const UPLOAD_ENDPOINT = isLocal()
  ? "http://localhost:4000/upload-photo"
  : "https://tellme-api.kwidea.com/upload-photo"; 

export default function PhotoFilter() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const navigate = useNavigate();

  const [streaming, setStreaming] = useState(false);
  const [selectedFilter, setSelectedFilter] = useState(filter1);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    async function initCamera() {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          alert("이 기기에서는 카메라를 사용할 수 없습니다.");
          console.error("mediaDevices/getUserMedia not supported", navigator);
          return;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          setStreaming(true);
        }
      } catch (err) {
        console.error("getUserMedia error:", err.name, err.message, err);
        alert("카메라 접근 실패 (" + err.name + "): " + err.message);
      }
    }

    initCamera();

    return () => {
      if (videoRef.current?.srcObject) {
        videoRef.current.srcObject.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // 캔버스에 카메라 이미지 + 오버레이 필터 합성 → Blob 반환
  const captureImageData = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const video = videoRef.current;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      
      img.onload = () => {
        try {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob((blob) => {
            if (blob) {
              resolve(blob);
            } else {
              reject(new Error("이미지를 Blob으로 변환하는데 실패했습니다."));
            }
          }, "image/png");
        } catch (err) {
          reject(new Error("필터 이미지 합성 실패: " + err.message));
        }
      };
      
      img.onerror = (err) => {
        reject(new Error("필터 이미지 로딩 실패: " + selectedFilter));
      };
      
      img.src = selectedFilter;
    });
  };

  // 🔥 새 방식: 이미지 Blob → 백엔드로 업로드 → URL 받아오기
  const uploadImageAndGetUrl = async (blob) => {
    if (!blob) {
      throw new Error("업로드할 이미지가 없습니다.");
    }

    const formData = new FormData();
    formData.append("file", blob, "photo.png");

    // 로컬 환경인 경우: 프로덕션 서버에 직접 업로드 (QR 코드용)
    // 프로덕션 환경인 경우: 프로덕션 서버에 업로드
    const uploadEndpoint = "https://tellme-api.kwidea.com/upload-photo";

    try {
      const res = await fetch(uploadEndpoint, {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        const errorMsg = text || `서버 오류 (${res.status} ${res.statusText})`;
        
        // 네트워크 오류나 서버 연결 실패인 경우
        if (res.status === 0 || res.status >= 500) {
          throw new Error(
            `서버 연결 실패: ${uploadEndpoint}\n` +
            `프로덕션 서버가 실행 중인지 확인하세요. (${errorMsg})`
          );
        }
        
        throw new Error(errorMsg);
      }

      let data;
      try {
        data = await res.json();
      } catch (parseErr) {
        const text = await res.text().catch(() => "");
        throw new Error(`서버 응답 파싱 실패: ${text || parseErr.message}`);
      }

      if (!data || !data.url) {
        throw new Error(
          `서버 응답에 url 필드가 없습니다. 응답: ${JSON.stringify(data)}`
        );
      }

      // QR 코드는 항상 프로덕션 URL 사용
      let imageUrl = data.url;
      
      // 로컬 URL이 반환된 경우 프로덕션 URL로 변환
      if (imageUrl.includes("localhost") || imageUrl.includes("127.0.0.1")) {
        imageUrl = imageUrl.replace(
          /http:\/\/localhost:\d+/,
          "https://tellme-api.kwidea.com"
        );
        imageUrl = imageUrl.replace(
          /http:\/\/127\.0\.0\.1:\d+/,
          "https://tellme-api.kwidea.com"
        );
      }

      // 프로덕션 URL인지 확인
      if (!imageUrl.includes("tellme-api.kwidea.com")) {
        console.warn("⚠️ 프로덕션 URL이 아닙니다:", imageUrl);
      }

      return imageUrl;
    } catch (err) {
      // 네트워크 에러 (서버 연결 불가)
      if (err.name === "TypeError" || err.message.includes("fetch")) {
        throw new Error(
          `서버 연결 실패: ${uploadEndpoint}\n` +
          `프로덕션 서버(https://tellme-api.kwidea.com)에 연결할 수 없습니다.`
        );
      }
      throw err;
    }
  };

  const handleCapture = async () => {
    // 로컬 환경이 아니면 QR 기능 비활성화
    if (!isLocal()) {
      alert("QR 코드 기능은 로컬 환경에서만 사용 가능합니다.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);

      // 1. 사진 + 필터 합성해서 Blob 획득
      const imageBlob = await captureImageData();

      // 2. 서버에 업로드하고 업로드된 이미지 URL 받기
      const imageUrl = await uploadImageAndGetUrl(imageBlob);
      console.log("✅ 업로드된 이미지 URL:", imageUrl);

      // 3. 이후 QR 페이지에서 이 URL을 대상으로 QR 생성하게 localStorage에 저장
      localStorage.setItem("photoUrl", imageUrl);

      // 4. QR 페이지로 이동
      navigate("/photo/qr");
    } catch (err) {
      console.error("❌ 에러:", err);
      alert("오류: " + err.message);
      setLoading(false);
    }
  };

  const filters = [filter1, filter2, filter3, filter4, filter5];

  if (loading) {
    return (
      <main className="photo-filter-wrap photo-filter-loading">
        <div className="robot-spinner">
          <img src={temiSpinner} alt="loading robot" className="robot-img" />
          <div className="dot-ring">
            {Array.from({ length: 12 }).map((_, i) => (
              <span key={i} className="dot" style={{ "--i": i }} />
            ))}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="photo-filter-wrap">
      {/* 🔙 왼쪽 위 뒤로가기 버튼 */}
      <button className="photo-back-btn" onClick={() => navigate(-1)}>
        ← 뒤로가기
      </button>

      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="camera-view"
      />

      {streaming && (
        <img src={selectedFilter} alt="filter" className="filter-overlay" />
      )}

      <canvas
        ref={canvasRef}
        width={640}
        height={480}
        style={{ display: "none" }}
      />

      <div className="filter-bar">
        {filters.map((f, i) => (
          <button
            key={i}
            className={`filter-option ${
              selectedFilter === f ? "active" : ""
            }`}
            onClick={() => setSelectedFilter(f)}
          >
            <img src={f} alt={`filter ${i + 1}`} />
          </button>
        ))}
      </div>

      <button
        className="capture-btn"
        onClick={handleCapture}
        style={{
          fontSize: "32px",
          padding: "0px 40px",
          width: "300px",
          height: "80px",
          borderRadius: "20px",
          fontWeight: "700",
        }}
      >
        촬영하기
      </button>
    </main>
  );
}
