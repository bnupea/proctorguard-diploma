import hashlib

def get_client_ip(request):
    forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")

def get_user_agent(request):
    return request.META.get("HTTP_USER_AGENT", "")

def get_geo_country(request):
    return request.META.get("HTTP_X_GEO_COUNTRY", "")[:2].upper()

def get_device_fingerprint(request):
    fingerprint = None
    if hasattr(request, "data") and isinstance(request.data, dict):
        fingerprint = request.data.get("device_fingerprint")
    
    fingerprint = fingerprint or request.headers.get("X-Device-Fingerprint")
    if fingerprint:
        return fingerprint[:128]
        
    fallback = f"{get_client_ip(request)}:{get_user_agent(request)}"
    return hashlib.sha256(fallback.encode("utf-8")).hexdigest()
