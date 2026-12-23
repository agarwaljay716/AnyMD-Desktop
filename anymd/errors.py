"""Errors whose messages are shown to the user as they are."""


class ConversionError(Exception):
    """A file could not be converted. str(error) is a plain-English reason."""


class UnsupportedFileError(ConversionError):
    pass


class EmptyFileError(ConversionError):
    pass


class CorruptFileError(ConversionError):
    pass


class PasswordProtectedError(ConversionError):
    pass


class FileAccessError(ConversionError):
    pass


class NoTextError(ConversionError):
    pass
