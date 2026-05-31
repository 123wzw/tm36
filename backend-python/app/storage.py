from minio import Minio
from minio.error import S3Error
from .config import settings
import io
import os


class MinioClient:
    def __init__(self):
        self.client = Minio(
            settings.MINIO_ENDPOINT,
            access_key=settings.MINIO_ACCESS_KEY,
            secret_key=settings.MINIO_SECRET_KEY,
            secure=settings.MINIO_SECURE
        )
        self.bucket = settings.MINIO_BUCKET
        self._ensure_bucket()
    
    def _ensure_bucket(self):
        try:
            if not self.client.bucket_exists(self.bucket):
                self.client.make_bucket(self.bucket)
        except S3Error as e:
            print(f"MinIO bucket error: {e}")
    
    def upload_file(self, file_path: str, object_name: str) -> str:
        self.client.fput_object(
            self.bucket,
            object_name,
            file_path
        )
        return object_name
    
    def upload_bytes(self, data: bytes, object_name: str, content_type: str = "application/octet-stream") -> str:
        self.client.put_object(
            self.bucket,
            object_name,
            io.BytesIO(data),
            length=len(data),
            content_type=content_type
        )
        return object_name
    
    def download_file(self, object_name: str, local_path: str):
        self.client.fget_object(
            self.bucket,
            object_name,
            local_path
        )
        return local_path
    
    def get_file_bytes(self, object_name: str) -> bytes:
        response = self.client.get_object(self.bucket, object_name)
        data = response.read()
        response.close()
        response.release_conn()
        return data
    
    def file_exists(self, object_name: str) -> bool:
        try:
            self.client.stat_object(self.bucket, object_name)
            return True
        except S3Error:
            return False
    
    def list_files(self, prefix: str = ""):
        objects = self.client.list_objects(self.bucket, prefix=prefix, recursive=True)
        return [obj.object_name for obj in objects]
    
    def delete_file(self, object_name: str):
        self.client.remove_object(self.bucket, object_name)


minio_client = MinioClient()
