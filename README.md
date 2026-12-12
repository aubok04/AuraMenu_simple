# AuraMenu Maroc

Markerless AI-Driven WebAR Restaurant Menu using client-side table segmentation (YOLOv8n-seg + ONNX Runtime Web) and automated 2D-to-3D dish reconstruction (InstantMesh).

## Overview
- Zero App Install: Customers scan a table QR code to open the menu in mobile Chrome over local HTTPS.
- Markerless AI Detection: Segments the dining table surface in real time (COCO Class 60) and anchors 3D .glb dishes onto it automatically.
- 2D-to-3D Pipeline: Restaurant admins upload a 2D dish photo and the backend generates and caches a 3D .glb model.

## Architecture & Role Separation
- Customer Menu (`/`): Public read-only menu accessed via table QR code with 3D preview, live YOLOv8n-seg AI Table AR, and dish ordering.
- Restaurant Admin (`/admin`): PIN-protected dashboard (default PIN: 1234) to upload 2D dish photos (converted to .glb via InstantMesh), edit/delete dishes, and generate the table QR code.

## Edge AI Table Placement
1. Preprocesses live WebRTC frames to 320x320 RGB in browser.
2. Runs yolov8n-seg.onnx locally via ONNX Runtime Web (WASM) to detect COCO Class 60 (dining table).
3. Uses the segmentation mask centroid and width to anchor and scale the 3D dish with an AI Mask ON/OFF toggle.

## Tech Stack & Quick Start
- Stack: Node.js, Express, MongoDB (with offline fallback), YOLOv8n-seg (ONNX), ONNX Runtime Web, WebRTC, `<model-viewer>`, InstantMesh.
- Setup: Run `npm install`, create `.env` (`MONGODB_URI`, `HF_TOKEN`, `ADMIN_PIN=1234`), and run `npm start`.
- URLs: Client Menu at `http://localhost:4000` (Mobile AR: `https://<YOUR_IP>:4443`) | Admin at `/admin`.
