from fastapi import APIRouter

from app.api.endpoints.admin import router as admin_router
from app.api.endpoints.health import router as health_router
from app.api.endpoints.iot_control import router as iot_control_router
from app.api.endpoints.movies import router as movies_router
from app.api.endpoints.notes import router as notes_router
from app.api.endpoints.quote import router as quote_router

api_router = APIRouter()
api_router.include_router(admin_router)
api_router.include_router(health_router)
api_router.include_router(movies_router)
api_router.include_router(quote_router)
api_router.include_router(notes_router)
api_router.include_router(iot_control_router)
