import os


def test_presigned_urls_are_regional_and_bind_checksum_and_size():
    os.environ.update(AWS_REGION="ap-south-1", AWS_ACCESS_KEY_ID="test", AWS_SECRET_ACCESS_KEY="test")
    from zerotray.aws import S3Blobs

    blobs = S3Blobs("zerotray-blobs")
    sha = "A" * 43 + "="
    post = blobs.presign_post("sessions/x.bin", sha, 1234, 60)
    assert post["url"] == "https://zerotray-blobs.s3.ap-south-1.amazonaws.com/"
    assert post["fields"]["x-amz-checksum-sha256"] == sha
    assert post["fields"]["x-amz-checksum-algorithm"] == "SHA256"
    import base64
    import json

    policy = json.loads(base64.b64decode(post["fields"]["policy"]))
    assert ["content-length-range", 1234, 1234] in policy["conditions"]
    assert {"x-amz-checksum-sha256": sha} in policy["conditions"]
    assert {"key": "sessions/x.bin"} in policy["conditions"]
    url = blobs.presign_get("sessions/x.bin", 30)
    assert url.startswith("https://zerotray-blobs.s3.ap-south-1.amazonaws.com/sessions/x.bin?") and "X-Amz-Expires=30" in url
