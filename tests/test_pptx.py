import pptx
from pptx.util import Inches

from anymd.converters import convert


def test_presentation(folder):
    presentation = pptx.Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[1])
    slide.shapes.title.text = "Plan 2027"
    body = slide.placeholders[1].text_frame
    body.text = "First"
    child = body.add_paragraph()
    child.text = "Detail"
    child.level = 1
    slide.notes_slide.notes_text_frame.text = "Remember to smile"

    second = presentation.slides.add_slide(presentation.slide_layouts[5])
    second.shapes.title.text = "Numbers"
    table = second.shapes.add_table(2, 2, Inches(1), Inches(2), Inches(5), Inches(1)).table
    for index, text in enumerate(["Year", "Sales", "2026", "10"]):
        table.cell(index // 2, index % 2).text = text
    source = folder / "präsentation 1.pptx"
    presentation.save(str(source))

    markdown = convert(source).markdown
    assert markdown.startswith("## Slide 1: Plan 2027\n\n- First\n    - Detail")
    assert "### Speaker notes\n\nRemember to smile" in markdown
    assert "## Slide 2: Numbers" in markdown
    assert "| Year | Sales |\n| --- | --- |\n| 2026 | 10 |" in markdown
