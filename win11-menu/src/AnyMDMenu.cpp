// AnyMD entry for the main context menu of Windows 11.
//
// Explorer loads this DLL through the package identity in AppxManifest.xml.
// All selected files go to one AnyMD.exe through a temporary list file.

#include <windows.h>
#include <shlwapi.h>
#include <shobjidl.h>

#include <atomic>
#include <iterator>
#include <new>
#include <string>
#include <vector>

// Keep this value equal to both Clsid values in AppxManifest.xml.
// {7C6ADE14-5669-4622-8890-D24EFA72FDAC}
static const CLSID CLSID_AnyMDMenu = {
    0x7c6ade14, 0x5669, 0x4622, {0x88, 0x90, 0xd2, 0x4e, 0xfa, 0x72, 0xfd, 0xac}};

static const wchar_t* const kSupported[] = {L".pdf", L".docx", L".pptx", L".txt",
                                            L".png", L".jpg",  L".jpeg"};

static HMODULE g_module = nullptr;
static std::atomic<long> g_references{0};

namespace {

std::wstring AppPath() {
    std::wstring path(32768, L'\0');
    const DWORD length =
        GetModuleFileNameW(g_module, path.data(), static_cast<DWORD>(path.size()));
    path.resize(length);
    const size_t slash = path.find_last_of(L'\\');
    return path.substr(0, slash + 1) + L"AnyMD.exe";
}

std::vector<std::wstring> SelectedPaths(IShellItemArray* items) {
    std::vector<std::wstring> paths;
    DWORD count = 0;
    if (!items || FAILED(items->GetCount(&count))) return paths;
    for (DWORD index = 0; index < count; ++index) {
        IShellItem* item = nullptr;
        if (FAILED(items->GetItemAt(index, &item))) continue;
        PWSTR path = nullptr;
        if (SUCCEEDED(item->GetDisplayName(SIGDN_FILESYSPATH, &path))) {
            paths.emplace_back(path);
            CoTaskMemFree(path);
        }
        item->Release();
    }
    return paths;
}

bool IsSupported(const std::wstring& path) {
    const wchar_t* extension = PathFindExtensionW(path.c_str());
    for (const wchar_t* supported : kSupported) {
        if (CompareStringOrdinal(extension, -1, supported, -1, TRUE) == CSTR_EQUAL) return true;
    }
    return false;
}

// Writes the paths as UTF-8, one per line. AnyMD.exe deletes the file.
HRESULT WriteList(const std::vector<std::wstring>& paths, std::wstring& list_path) {
    wchar_t folder[MAX_PATH + 1];
    const DWORD length = GetTempPathW(static_cast<DWORD>(std::size(folder)), folder);
    if (length == 0 || length >= std::size(folder)) return E_FAIL;

    GUID id;
    HRESULT result = CoCreateGuid(&id);
    if (FAILED(result)) return result;
    wchar_t name[40];
    StringFromGUID2(id, name, static_cast<int>(std::size(name)));
    list_path = std::wstring(folder) + L"anymd-files-" + name + L".txt";

    std::string data;
    for (const std::wstring& path : paths) {
        const int size = WideCharToMultiByte(CP_UTF8, 0, path.c_str(),
                                             static_cast<int>(path.size()), nullptr, 0,
                                             nullptr, nullptr);
        if (size <= 0) continue;
        const size_t start = data.size();
        data.resize(start + size);
        WideCharToMultiByte(CP_UTF8, 0, path.c_str(), static_cast<int>(path.size()),
                            &data[start], size, nullptr, nullptr);
        data += '\n';
    }

    const HANDLE file = CreateFileW(list_path.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW,
                                    FILE_ATTRIBUTE_NORMAL, nullptr);
    if (file == INVALID_HANDLE_VALUE) return HRESULT_FROM_WIN32(GetLastError());
    DWORD written = 0;
    const BOOL ok = WriteFile(file, data.data(), static_cast<DWORD>(data.size()), &written, nullptr);
    CloseHandle(file);
    if (!ok || written != data.size()) {
        DeleteFileW(list_path.c_str());
        return E_FAIL;
    }
    return S_OK;
}

HRESULT StartApp(const std::vector<std::wstring>& paths) {
    std::wstring list_path;
    const HRESULT result = WriteList(paths, list_path);
    if (FAILED(result)) return result;

    const std::wstring app = AppPath();
    std::wstring command = L"\"" + app + L"\" --files-from \"" + list_path + L"\"";
    STARTUPINFOW startup = {};
    startup.cb = sizeof(startup);
    PROCESS_INFORMATION process = {};
    if (!CreateProcessW(app.c_str(), command.data(), nullptr, nullptr, FALSE, 0, nullptr, nullptr,
                        &startup, &process)) {
        const HRESULT error = HRESULT_FROM_WIN32(GetLastError());
        DeleteFileW(list_path.c_str());
        return error;
    }
    CloseHandle(process.hThread);
    CloseHandle(process.hProcess);
    return S_OK;
}

class MenuCommand final : public IExplorerCommand {
public:
    MenuCommand() { ++g_references; }

    // IUnknown
    IFACEMETHODIMP QueryInterface(REFIID id, void** object) override {
        if (!object) return E_POINTER;
        if (IsEqualIID(id, __uuidof(IUnknown)) || IsEqualIID(id, __uuidof(IExplorerCommand))) {
            *object = static_cast<IExplorerCommand*>(this);
            AddRef();
            return S_OK;
        }
        *object = nullptr;
        return E_NOINTERFACE;
    }
    IFACEMETHODIMP_(ULONG) AddRef() override { return ++references_; }
    IFACEMETHODIMP_(ULONG) Release() override {
        const ULONG left = --references_;
        if (left == 0) delete this;
        return left;
    }

    // IExplorerCommand
    IFACEMETHODIMP GetTitle(IShellItemArray*, PWSTR* title) override {
        return SHStrDupW(L"Convert to Markdown with AnyMD", title);
    }
    IFACEMETHODIMP GetIcon(IShellItemArray*, PWSTR* icon) override {
        try {
            return SHStrDupW((AppPath() + L",0").c_str(), icon);
        } catch (const std::bad_alloc&) {
            return E_OUTOFMEMORY;
        }
    }
    IFACEMETHODIMP GetToolTip(IShellItemArray*, PWSTR* tip) override {
        *tip = nullptr;
        return E_NOTIMPL;
    }
    IFACEMETHODIMP GetCanonicalName(GUID* name) override {
        *name = CLSID_AnyMDMenu;
        return S_OK;
    }
    IFACEMETHODIMP GetState(IShellItemArray* items, BOOL, EXPCMDSTATE* state) override {
        *state = ECS_HIDDEN;
        try {
            const std::vector<std::wstring> paths = SelectedPaths(items);
            if (paths.empty()) return S_OK;
            for (const std::wstring& path : paths) {
                if (!IsSupported(path)) return S_OK;
            }
            *state = ECS_ENABLED;
            return S_OK;
        } catch (const std::bad_alloc&) {
            return E_OUTOFMEMORY;
        }
    }
    IFACEMETHODIMP Invoke(IShellItemArray* items, IBindCtx*) override {
        try {
            const std::vector<std::wstring> paths = SelectedPaths(items);
            return paths.empty() ? S_OK : StartApp(paths);
        } catch (const std::bad_alloc&) {
            return E_OUTOFMEMORY;
        }
    }
    IFACEMETHODIMP GetFlags(EXPCMDFLAGS* flags) override {
        *flags = ECF_DEFAULT;
        return S_OK;
    }
    IFACEMETHODIMP EnumSubCommands(IEnumExplorerCommand** commands) override {
        *commands = nullptr;
        return E_NOTIMPL;
    }

private:
    ~MenuCommand() { --g_references; }
    std::atomic<ULONG> references_{1};
};

class ClassFactory final : public IClassFactory {
public:
    ClassFactory() { ++g_references; }

    IFACEMETHODIMP QueryInterface(REFIID id, void** object) override {
        if (!object) return E_POINTER;
        if (IsEqualIID(id, __uuidof(IUnknown)) || IsEqualIID(id, __uuidof(IClassFactory))) {
            *object = static_cast<IClassFactory*>(this);
            AddRef();
            return S_OK;
        }
        *object = nullptr;
        return E_NOINTERFACE;
    }
    IFACEMETHODIMP_(ULONG) AddRef() override { return ++references_; }
    IFACEMETHODIMP_(ULONG) Release() override {
        const ULONG left = --references_;
        if (left == 0) delete this;
        return left;
    }
    IFACEMETHODIMP CreateInstance(IUnknown* outer, REFIID id, void** object) override {
        if (!object) return E_POINTER;
        *object = nullptr;
        if (outer) return CLASS_E_NOAGGREGATION;
        MenuCommand* command = new (std::nothrow) MenuCommand();
        if (!command) return E_OUTOFMEMORY;
        const HRESULT result = command->QueryInterface(id, object);
        command->Release();
        return result;
    }
    IFACEMETHODIMP LockServer(BOOL lock) override {
        if (lock) {
            ++g_references;
        } else {
            --g_references;
        }
        return S_OK;
    }

private:
    ~ClassFactory() { --g_references; }
    std::atomic<ULONG> references_{1};
};

}  // namespace

STDAPI DllGetClassObject(REFCLSID class_id, REFIID interface_id, void** object) {
    if (!object) return E_POINTER;
    *object = nullptr;
    if (!IsEqualCLSID(class_id, CLSID_AnyMDMenu)) return CLASS_E_CLASSNOTAVAILABLE;
    ClassFactory* factory = new (std::nothrow) ClassFactory();
    if (!factory) return E_OUTOFMEMORY;
    const HRESULT result = factory->QueryInterface(interface_id, object);
    factory->Release();
    return result;
}

STDAPI DllCanUnloadNow() { return g_references == 0 ? S_OK : S_FALSE; }

BOOL APIENTRY DllMain(HMODULE module, DWORD reason, LPVOID) {
    if (reason == DLL_PROCESS_ATTACH) {
        g_module = module;
        DisableThreadLibraryCalls(module);
    }
    return TRUE;
}
