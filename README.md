# AuraMenu — Full-Stack 3D & WebAR Restaurant Platform

A full-stack interactive restaurant menu that transforms single 2D food photos into textured 3D .glb models using AI and lets customers preview dishes directly on their table through browser-native WebAR.

## Architecture & Tech Stack
* **Frontend:** HTML5, CSS3, Vanilla JS, model-viewer (Three.js / WebGL), WebRTC (getUserMedia)
* **Backend:** Node.js, Express.js, Multer, @gradio/client
* **Database:** MongoDB, Mongoose ODM
* **AI Pipeline:** InstantMesh (Multi-View Diffusion + Sparse-View LRM) hosted on Hugging Face

## Key Engineering Highlights
* **2D-to-3D Reconstruction:** Admins upload a single 2D dish image via Multer; Node.js sends it through the Gradio API to InstantMesh to reconstruct a .glb mesh.
* **Local Asset Caching:** Generated .glb files are cached locally under /public/models/ while MongoDB stores only metadata and relative paths, enabling <100ms 3D load times and offline reliability.
* **Zero-Install WebAR:** Composites a transparent WebGL model-viewer canvas over a live WebRTC camera stream with automatic RGB/IR camera filtering and drag/scale controls.

## Quick Start
1. Clone the repository: git clone https://github.com/aubok04/AuraMenu_simple.git && cd AuraMenu_simple
2. Install dependencies: npm install
3. Copy .env.example to .env and configure MONGODB_URI and HF_TOKEN
4. Start the server: node server.js (opens at http://localhost:4000)

## Security Hygiene
* Secrets and database URIs are isolated in .env (excluded via .gitignore) with .env.example provided as a template.
* Runtime user uploads (/public/uploads/) and node_modules/ are excluded from version control.
* Deleting a dish via the API automatically purges its associated image and .glb assets from disk.
