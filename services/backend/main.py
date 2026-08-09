import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from database import engine, Base
from routes import router as api_router

# Initialize SQLite database tables
Base.metadata.create_all(bind=engine)

# Create static directories for generated images
os.makedirs("static/images", exist_ok=True)

# Initialize FastAPI application
app = FastAPI(title="Local Flashcards API")

# Configure CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static files to serve local AI generated images
app.mount("/static", StaticFiles(directory="static"), name="static")

# Root Healthcheck Endpoint
@app.get("/", tags=["Health"])
def read_root():
    return {"status": "ok", "message": "Local Flashcards API is running"}

# Include API Routes
app.include_router(api_router)
