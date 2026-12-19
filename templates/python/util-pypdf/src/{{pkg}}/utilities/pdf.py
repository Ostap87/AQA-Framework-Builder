"""The text of a PDF document (pypdf), for tests that check a generated report, invoice or export."""

import io

from pypdf import PdfReader


def pdf_text(data: bytes) -> list[str]:
    """The text of each page in order (an empty string for a page without text)."""
    return [page.extract_text() for page in PdfReader(io.BytesIO(data)).pages]
