from anymd.services.optimizer import optimize


def test_invisible_characters():
    assert optimize("a\u200bb \ufeffc\u00add\u00a0e\n") == "ab cd e\n"


def test_joiners_in_hindi_and_emoji_are_kept():
    text = "क्\u200dष 👨\u200d👩\u200d👧\n"
    assert optimize(text) == text


def test_spacing():
    assert optimize("one   two \n\n\n\nthree\t four\n\n") == "one two\n\nthree four\n"


def test_adjacent_duplicates_only():
    assert optimize("Same\n\nSame\n\nOther\n\nSame\n") == "Same\n\nOther\n\nSame\n"
    assert optimize("line\nline\nnext\n") == "line\nnext\n"


def test_table_rows_are_data():
    table = "| a | b |\n| --- | --- |\n| 1 | 1 |\n| 1 | 1 |\n"
    assert optimize(table) == table
    assert optimize("| a   |  b |\n| :----- | ---: |\n") == "| a | b |\n| :--- | ---: |\n"


def test_code_is_protected():
    code = "```python\nx  =  1\n\n\n\nx  =  1\nx  =  1\u200b   \n```\n"
    assert optimize(code) == code
    assert optimize("Use `a  b`   now\n") == "Use `a  b` now\n"
    indented = "Text\n\n    x  =  1\n    x  =  1\n"
    assert optimize(indented) == indented


def test_nested_list_indentation_and_line_breaks_stay():
    text = "- a\n    - b\n"
    assert optimize(text) == text
    assert optimize("first  \nsecond\n") == "first  \nsecond\n"


def test_running_twice_changes_nothing():
    once = optimize("A  b\n\n\nA b\n\n- x\n-  x\n")
    assert optimize(once) == once
