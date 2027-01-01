#!/usr/bin/env python3
"""Минимальный zipalign: выравнивает данные каждой записи APK на границу 4 байта
и хранит classes.dex / resources.arsc БЕЗ сжатия (как это делает aapt2) —
иначе часть Android-установщиков/рантаймов не принимает или не запускает APK.

Использование: zipalign.py <вход.apk> <выход.apk>
Подпись нужно ставить ПОСЛЕ выравнивания (apksigner в build-apk.sh это делает).
"""
import io
import struct
import sys
import zipfile

STORE_UNCOMPRESSED = {"classes.dex", "resources.arsc"}


def padding_for(local_header_size):
    """Extra-поле (id 0 + нули), чтобы (offset + заголовок + extra) % 4 == 0."""
    for extra_len in (0, 4, 5, 6, 7, 8, 9, 10, 11):
        if (local_header_size + extra_len) % 4 == 0:
            if extra_len == 0:
                return b""
            return struct.pack("<HH", 0x0000, extra_len - 4) + b"\x00" * (extra_len - 4)
    raise AssertionError("не удалось подобрать выравнивание")


def align(src_path, dst_path):
    src = zipfile.ZipFile(src_path)
    buf = io.BytesIO()
    out = zipfile.ZipFile(buf, "w")
    for item in src.infolist():
        info = zipfile.ZipInfo(item.filename, date_time=item.date_time)
        info.compress_type = (
            zipfile.ZIP_STORED if item.filename in STORE_UNCOMPRESSED else item.compress_type
        )
        info.external_attr = item.external_attr
        # Локальный заголовок: 30 байт + имя файла + extra; выравниваем начало данных
        info.extra = padding_for(buf.tell() + 30 + len(item.filename.encode("utf-8")))
        out.writestr(info, src.read(item.filename))
    out.close()
    raw = buf.getvalue()

    # Самопроверка: все записи выровнены, dex/arsc — без сжатия
    check = zipfile.ZipFile(io.BytesIO(raw))
    for i in check.infolist():
        fnlen, extralen = struct.unpack_from("<HH", raw, i.header_offset + 26)
        data_off = i.header_offset + 30 + fnlen + extralen
        assert data_off % 4 == 0, f"{i.filename}: data offset {data_off} не по границе 4"
        if i.filename in STORE_UNCOMPRESSED:
            assert i.compress_type == zipfile.ZIP_STORED, f"{i.filename} должен быть STORED"
    with open(dst_path, "wb") as f:
        f.write(raw)
    print(f"zipalign OK: {src_path} -> {dst_path} ({len(raw)} байт)")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(2)
    align(sys.argv[1], sys.argv[2])
