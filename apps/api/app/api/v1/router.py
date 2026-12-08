from fastapi import APIRouter

from app.api.v1 import auth, dashboard, lab_admin, province_input

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(dashboard.router)
api_router.include_router(province_input.router)
api_router.include_router(lab_admin.router)
