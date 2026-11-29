#!/usr/bin/env python3
"""MediGuide AI Backend Development Server

Run with: uvicorn backend.main:app --reload

This is the standard FastAPI startup script. Use `npm start` for the combined
Node.js development stack that includes hot-reloading of frontend assets.
"""

if __name__ == "__main__":
    import os
    import uvicorn

    # Allow port override from environment
    port = int(os.getenv("PORT", "5600"))
    host = os.getenv("HOST", "0.0.0.0")

    print(f"Starting MediGuide AI Backend on {host}:{port}...")
    print(f"Features: JWT auth, Ollama AI, MongoDB, Claude 3.5 Sonnet + vision support")

    uvicorn.run(
        "backend.main:app",
        host=host,
        port=port,
        reload=True,
        reload_dirs=["backend", "backend/api", "backend/models"],
    )
