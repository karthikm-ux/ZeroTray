import base64
import hashlib
import json
import struct
import sys
import uuid
from pathlib import Path

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat


def b64u(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


def jwk(priv: ec.EllipticCurvePrivateKey) -> dict:
    n = priv.private_numbers()
    return {
        "kty": "EC",
        "crv": "P-256",
        "d": b64u(n.private_value.to_bytes(32, "big")),
        "x": b64u(n.public_numbers.x.to_bytes(32, "big")),
        "y": b64u(n.public_numbers.y.to_bytes(32, "big")),
    }


def raw_pub(priv: ec.EllipticCurvePrivateKey) -> bytes:
    return priv.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)


def main(out: Path) -> None:
    customer = ec.derive_private_key(int.from_bytes(hashlib.sha256(b"kat-customer").digest(), "big") % (2**255), ec.SECP256R1())
    vendor = ec.derive_private_key(int.from_bytes(hashlib.sha256(b"kat-vendor").digest(), "big") % (2**255), ec.SECP256R1())
    session_id = "6f1c2a9e-3b4d-4e5f-8a7b-9c0d1e2f3a4b"
    shop_session_id = "0a1b2c3d-4e5f-4a6b-9c8d-7e6f5a4b3c2d"
    vendor_account_id = "sharma-xerox"
    salt = bytes(range(16))
    wrap_iv = bytes(range(100, 112))
    doc_iv = bytes(range(200, 212))
    dek = hashlib.sha256(b"kat-dek").digest()
    envelope = b"ZFPV\x01" + struct.pack(">I", 2) + b"{}" + b"%PDF-1.4 kat"

    proto = b"ZFPV-1"
    sid, ssid = uuid.UUID(session_id).bytes, uuid.UUID(shop_session_id).bytes
    vid = vendor_account_id.encode()
    customer_pub, vendor_pub = raw_pub(customer), raw_pub(vendor)
    info = proto + sid + ssid + struct.pack(">H", len(vid)) + vid + customer_pub + vendor_pub

    shared = customer.exchange(ec.ECDH(), vendor.public_key())
    assert shared == vendor.exchange(ec.ECDH(), customer.public_key())
    kek = HKDF(algorithm=hashes.SHA256(), length=32, salt=salt, info=info).derive(shared)
    wrapped = AESGCM(kek).encrypt(wrap_iv, dek, proto + sid + ssid)
    doc_ct = AESGCM(dek).encrypt(doc_iv, envelope, proto + sid)

    vectors = {
        "generator": "Python cryptography (OpenSSL backend) - independent of the JS implementation",
        "customer_jwk": jwk(customer),
        "vendor_jwk": jwk(vendor),
        "customer_pub": b64u(customer_pub),
        "vendor_pub": b64u(vendor_pub),
        "session_id": session_id,
        "shop_session_id": shop_session_id,
        "vendor_account_id": vendor_account_id,
        "hkdf_salt": b64u(salt),
        "hkdf_info": b64u(info),
        "wrap_iv": b64u(wrap_iv),
        "doc_iv": b64u(doc_iv),
        "dek": b64u(dek),
        "envelope": b64u(envelope),
        "expected_shared_secret": b64u(shared),
        "expected_kek": b64u(kek),
        "expected_wrapped_dek": b64u(wrapped),
        "expected_doc_ciphertext": b64u(doc_ct),
    }
    out.write_text(json.dumps(vectors, indent=2) + "\n")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
