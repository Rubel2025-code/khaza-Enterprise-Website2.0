"""Safe handling of uploaded vehicle photos.

Every upload is opened with Pillow, checked, and RE-ENCODED as a plain JPEG. That rejects
files that merely pretend to be images, strips EXIF/GPS metadata, and keeps files small.
"""
import io

from django.core.files.base import ContentFile
from PIL import Image, ImageOps
from rest_framework.exceptions import ValidationError

from .models import MAX_IMAGE_BYTES

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_DIMENSION = 1600          # longest side after processing
MAX_PIXELS = 40_000_000       # refuse "decompression bomb" style images
INVALID = "Upload a valid image (JPEG, PNG or WebP)."


def process_uploaded_image(upload):
    """Return a ContentFile (JPEG) built from an uploaded file, or raise ValidationError."""
    if upload.size > MAX_IMAGE_BYTES:
        raise ValidationError("Image must be 5 MB or smaller.")
    try:
        upload.seek(0)
        with Image.open(upload) as probe:
            fmt, (width, height) = probe.format, probe.size
            probe.verify()
        if fmt not in ALLOWED_FORMATS:
            raise ValidationError(INVALID)
        if width * height > MAX_PIXELS:
            raise ValidationError("Image dimensions are too large.")
        upload.seek(0)
        with Image.open(upload) as img:
            img = ImageOps.exif_transpose(img)  # honour phone-camera rotation, then drop EXIF
            if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                rgba = img.convert("RGBA")
                flat = Image.new("RGB", rgba.size, (255, 255, 255))
                flat.paste(rgba, mask=rgba.split()[-1])
                img = flat
            else:
                img = img.convert("RGB")
            img.thumbnail((MAX_DIMENSION, MAX_DIMENSION), Image.Resampling.LANCZOS)
            buffer = io.BytesIO()
            img.save(buffer, "JPEG", quality=85, optimize=True, progressive=True)
    except ValidationError:
        raise
    except Exception:  # corrupt, truncated, unsupported, decompression bomb, ...
        raise ValidationError(INVALID)
    return ContentFile(buffer.getvalue(), name="image.jpg")
