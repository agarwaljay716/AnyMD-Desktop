import docx
from docx.enum.style import WD_STYLE_TYPE
from docx.opc.constants import RELATIONSHIP_TYPE
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

from anymd.converters import convert


def add_link(paragraph, text, address):
    relation = paragraph.part.relate_to(address, RELATIONSHIP_TYPE.HYPERLINK, is_external=True)
    link = OxmlElement("w:hyperlink")
    link.set(qn("r:id"), relation)
    run = OxmlElement("w:r")
    node = OxmlElement("w:t")
    node.text = text
    run.append(node)
    link.append(run)
    paragraph._p.append(link)


def test_document(folder):
    document = docx.Document()
    document.add_heading("Report", level=0)
    document.add_heading("Goals", level=2)
    paragraph = document.add_paragraph("Some ")
    paragraph.add_run("bold").bold = True
    paragraph.add_run(" and ")
    paragraph.add_run("italic").italic = True
    paragraph.add_run(" text, see ")
    add_link(paragraph, "the site", "https://example.com/a")
    document.add_paragraph("Apple", style="List Bullet")
    document.add_paragraph("Deep", style="List Bullet 2")
    document.add_paragraph("First", style="List Number")
    document.add_paragraph("Second", style="List Number")
    document.add_paragraph("Wise words", style="Quote")
    document.styles.add_style("Source Code", WD_STYLE_TYPE.PARAGRAPH)
    document.add_paragraph("def f():", style="Source Code")
    document.add_paragraph("    return 1", style="Source Code")
    paragraph = document.add_paragraph("Run ")
    paragraph.add_run("pip").font.name = "Consolas"
    table = document.add_table(rows=2, cols=2)
    for cell, text in zip(table._cells, ["Name", "Value", "a|b", "2"]):
        cell.text = text
    source = folder / "my report ü.docx"
    document.save(str(source))

    markdown = convert(source).markdown
    assert markdown.startswith("# Report\n\n## Goals\n\n")
    assert "Some **bold** and *italic* text, see [the site](https://example.com/a)" in markdown
    assert "- Apple" in markdown
    assert "1. First\n2. Second" in markdown
    assert "> Wise words" in markdown
    assert "```\ndef f():\n    return 1\n```" in markdown
    assert "Run `pip`" in markdown
    assert "| Name | Value |\n| --- | --- |\n| a\\|b | 2 |" in markdown


def test_merged_cells_are_not_repeated(folder):
    document = docx.Document()
    table = document.add_table(rows=2, cols=2)
    table.cell(0, 0).merge(table.cell(0, 1)).text = "Wide"
    table.cell(1, 0).text = "a"
    table.cell(1, 1).text = "b"
    source = folder / "merged.docx"
    document.save(str(source))
    markdown = convert(source).markdown
    assert markdown.count("Wide") == 1
    assert "| a | b |" in markdown


def test_markdown_characters_are_escaped(folder):
    document = docx.Document()
    document.add_paragraph("# not a heading with 2 * 3 and snake_case")
    source = folder / "escape.docx"
    document.save(str(source))
    assert convert(source).markdown == "\\# not a heading with 2 \\* 3 and snake_case\n"
