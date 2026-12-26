"use strict";

/* =========================================
   CLOUD DATABASE + AUTHENTICATION
========================================= */
const cloudConfig = window.DEV_SAIDUL_CONFIG || {};
const cloudReady = Boolean(
    window.supabase?.createClient &&
    cloudConfig.SUPABASE_URL &&
    cloudConfig.SUPABASE_PUBLISHABLE_KEY &&
    !cloudConfig.SUPABASE_PUBLISHABLE_KEY.includes("PASTE_") &&
    cloudConfig.CLOUDINARY_CLOUD_NAME &&
    cloudConfig.CLOUDINARY_UPLOAD_PRESET
);
const cloudDB = cloudReady ? window.supabase.createClient(
    cloudConfig.SUPABASE_URL, cloudConfig.SUPABASE_PUBLISHABLE_KEY
) : null;
let currentCloudUser = null;
const authForm = document.getElementById("authForm");
const authEmail = document.getElementById("authEmail");
const authPassword = document.getElementById("authPassword");
const authStatus = document.getElementById("authStatus");
const signUpButton = document.getElementById("signUpButton");
const signOutButton = document.getElementById("signOutButton");

function showAuthStatus(message, isError = false) {
    if (authStatus) { authStatus.textContent = message; authStatus.style.color = isError ? "#ff647c" : ""; }
}
function updateAuthUI() {
    if (!authForm) return;
    authEmail.hidden = Boolean(currentCloudUser);
    authPassword.hidden = Boolean(currentCloudUser);
    authForm.querySelector('button[type="submit"]').hidden = Boolean(currentCloudUser);
    signUpButton.hidden = Boolean(currentCloudUser);
    signOutButton.hidden = !currentCloudUser;
    showAuthStatus(currentCloudUser ? `Signed in: ${currentCloudUser.email}. Cloud sync is active.` : "Sign in to sync files across devices.");
}
async function refreshCloudFiles() {
    if (!currentCloudUser) { photos = []; documents = []; renderPhotos(); renderDocuments(); return; }
    await Promise.all([loadPhotos(), loadDocuments()]);
}
async function signInToCloud(email, password) {
    const { data, error } = await cloudDB.auth.signInWithPassword({ email, password });
    if (error) throw error;
    currentCloudUser = data.user; updateAuthUI(); await refreshCloudFiles();
}
if (authForm) authForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!cloudReady) return showAuthStatus("আগে config.js ফাইলে Supabase Publishable Key বসাও।", true);
    try { showAuthStatus("Signing in..."); await signInToCloud(authEmail.value.trim(), authPassword.value); }
    catch (error) { showAuthStatus(error.message || "Login failed.", true); }
});
if (signUpButton) signUpButton.addEventListener("click", async () => {
    if (!cloudReady) return showAuthStatus("আগে config.js ফাইলে Supabase Publishable Key বসাও।", true);
    try {
        const { data, error } = await cloudDB.auth.signUp({ email: authEmail.value.trim(), password: authPassword.value });
        if (error) throw error;
        if (data.session) { currentCloudUser = data.user; updateAuthUI(); await refreshCloudFiles(); }
        else showAuthStatus("Account তৈরি হয়েছে। Email confirmation চাইলে email verify করে Login করো।");
    } catch (error) { showAuthStatus(error.message || "Account creation failed.", true); }
});
if (signOutButton) signOutButton.addEventListener("click", async () => {
    try { const { error } = await cloudDB.auth.signOut(); if (error) throw error; currentCloudUser = null; updateAuthUI(); await refreshCloudFiles(); }
    catch (error) { showAuthStatus(error.message || "Logout failed.", true); }
});
if (cloudReady) {
    cloudDB.auth.onAuthStateChange((_event, session) => {
        currentCloudUser = session?.user || null; updateAuthUI();
        if (currentCloudUser) setTimeout(() => refreshCloudFiles().catch(err => showAuthStatus(err.message, true)), 0);
        else { photos = []; documents = []; if (typeof renderPhotos === "function") renderPhotos(); if (typeof renderDocuments === "function") renderDocuments(); }
    });
    cloudDB.auth.getSession().then(({ data }) => { currentCloudUser = data.session?.user || null; updateAuthUI(); if (currentCloudUser) refreshCloudFiles().catch(err => showAuthStatus(err.message, true)); });
} else { updateAuthUI(); showAuthStatus("config.js-এ Supabase Publishable Key বসালে Cloud Sync চালু হবে।", true); }

async function uploadToCloudinary(file) {
    const form = new FormData(); form.append("file", file); form.append("upload_preset", cloudConfig.CLOUDINARY_UPLOAD_PRESET);
    const endpoint = `https://api.cloudinary.com/v1_1/${cloudConfig.CLOUDINARY_CLOUD_NAME}/auto/upload`;
    const response = await fetch(endpoint, { method: "POST", body: form });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || "Cloudinary upload failed.");
    return result;
}
async function saveCloudMetadata(file, kind, uploaded) {
    if (!currentCloudUser) throw new Error("প্রথমে Cloud Account-এ Login করো।");
    const row = { user_id: currentCloudUser.id, name: file.name, file_type: kind, mime_type: file.type || "application/octet-stream", file_size: file.size, cloudinary_url: uploaded.secure_url, public_id: uploaded.public_id };
    const { error } = await cloudDB.from("files").insert(row);
    if (error) throw error;
}
async function getCloudMetadata(kind) {
    if (!currentCloudUser) return [];
    const { data, error } = await cloudDB.from("files").select("id,user_id,name,file_type,mime_type,file_size,cloudinary_url,public_id,created_at").eq("user_id", currentCloudUser.id).eq("file_type", kind).order("created_at", { ascending: true });
    if (error) throw error; return data || [];
}
async function deleteCloudMetadata(id) {
    const { error } = await cloudDB.from("files").delete().eq("id", id).eq("user_id", currentCloudUser.id);
    if (error) throw error;
}
async function clearCloudMetadata(kind) {
    const { error } = await cloudDB.from("files").delete().eq("user_id", currentCloudUser.id).eq("file_type", kind);
    if (error) throw error;
}



/* =========================================
   01. LANGUAGE SYSTEM
========================================= */

const languageToggle = document.getElementById("languageToggle");

let currentLanguage =
    localStorage.getItem("websiteLanguage") || "bn";

function translate(en, bn) {
    return currentLanguage === "bn" ? bn : en;
}

function updateLanguage() {
    document.documentElement.lang = currentLanguage;

    document.querySelectorAll("[data-en]").forEach(element => {
        const value = element.getAttribute(`data-${currentLanguage}`);

        if (value !== null) {
            element.textContent = value;
        }
    });

    document.querySelectorAll("[data-placeholder-en]").forEach(element => {
        element.placeholder =
            element.getAttribute(`data-placeholder-${currentLanguage}`) || "";
    });

    languageToggle.textContent =
        currentLanguage === "bn" ? "English" : "বাংলা";

    updateCounts();

    localStorage.setItem("websiteLanguage", currentLanguage);
}

languageToggle.addEventListener("click", () => {
    currentLanguage = currentLanguage === "bn" ? "en" : "bn";
    updateLanguage();
});


/* =========================================
   02. DARK / LIGHT MODE
========================================= */

const themeToggle = document.getElementById("themeToggle");

let currentTheme =
    localStorage.getItem("websiteTheme") || "dark";

function updateTheme() {
    document.body.classList.toggle(
        "light",
        currentTheme === "light"
    );

    themeToggle.textContent =
        currentTheme === "dark"
            ? "☀️ Light Mode"
            : "🌙 Dark Mode";

    localStorage.setItem("websiteTheme", currentTheme);
}

themeToggle.addEventListener("click", () => {
    currentTheme = currentTheme === "dark" ? "light" : "dark";
    updateTheme();
});


/* =========================================
   03. INDEXEDDB DATABASE
========================================= */

const DB_NAME = "DevSaidulHelperDB";
const DB_VERSION = 2;

const FILE_STORE = "files";
const SETTINGS_STORE = "settings";

let db = null;

function openDatabase() {
    return new Promise((resolve, reject) => {

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = event => {

            const database = event.target.result;

            if (!database.objectStoreNames.contains(FILE_STORE)) {

                const store = database.createObjectStore(
                    FILE_STORE,
                    {
                        keyPath: "id",
                        autoIncrement: true
                    }
                );

                store.createIndex("kind", "kind", {
                    unique: false
                });
            }

            if (!database.objectStoreNames.contains(SETTINGS_STORE)) {

                database.createObjectStore(
                    SETTINGS_STORE,
                    {
                        keyPath: "key"
                    }
                );
            }
        };

        request.onsuccess = event => {

            db = event.target.result;

            db.onversionchange = () => {
                db.close();
                console.warn("Database version changed. Reload the page.");
            };

            resolve(db);
        };

        request.onerror = () => {
            reject(request.error);
        };

        request.onblocked = () => {
            console.warn("Database upgrade is blocked by another tab.");
        };
    });
}


/* =========================================
   04. DATABASE HELPERS
========================================= */

function getAllRecords() {

    return new Promise((resolve, reject) => {

        if (!db) {
            reject(new Error("Database is not initialized."));
            return;
        }

        const transaction = db.transaction(
            FILE_STORE,
            "readonly"
        );

        const request = transaction
            .objectStore(FILE_STORE)
            .getAll();

        let result = [];

        request.onsuccess = () => {
            result = request.result;
        };

        transaction.oncomplete = () => {
            resolve(result);
        };

        transaction.onerror = () => {
            reject(transaction.error);
        };

        transaction.onabort = () => {
            reject(transaction.error || new Error("Read transaction aborted."));
        };
    });
}


/* Save file and wait until transaction completes */

function saveRecord(record) {

    return new Promise((resolve, reject) => {

        if (!db) {
            reject(new Error("Database is not initialized."));
            return;
        }

        const transaction = db.transaction(
            FILE_STORE,
            "readwrite"
        );

        const request = transaction
            .objectStore(FILE_STORE)
            .add(record);

        let savedId = null;

        request.onsuccess = () => {
            savedId = request.result;
        };

        request.onerror = () => {
            console.error("Save request error:", request.error);
        };

        transaction.oncomplete = () => {
            resolve(savedId);
        };

        transaction.onerror = () => {
            reject(transaction.error);
        };

        transaction.onabort = () => {
            reject(
                transaction.error ||
                new Error("File storage transaction aborted.")
            );
        };
    });
}


/* Delete file */

function deleteRecord(id) {

    return new Promise((resolve, reject) => {

        if (!db) {
            reject(new Error("Database is not initialized."));
            return;
        }

        const transaction = db.transaction(
            FILE_STORE,
            "readwrite"
        );

        transaction.objectStore(FILE_STORE).delete(id);

        transaction.oncomplete = () => {
            resolve();
        };

        transaction.onerror = () => {
            reject(transaction.error);
        };

        transaction.onabort = () => {
            reject(transaction.error);
        };
    });
}


/* Delete all records of a particular type */

function clearRecordType(kind) {

    return new Promise((resolve, reject) => {

        if (!db) {
            reject(new Error("Database is not initialized."));
            return;
        }

        const transaction = db.transaction(
            FILE_STORE,
            "readwrite"
        );

        const store = transaction.objectStore(FILE_STORE);

        const request = store.openCursor();

        request.onsuccess = event => {

            const cursor = event.target.result;

            if (cursor) {

                if (cursor.value.kind === kind) {
                    cursor.delete();
                }

                cursor.continue();
            }
        };

        transaction.oncomplete = () => {
            resolve();
        };

        transaction.onerror = () => {
            reject(transaction.error);
        };

        transaction.onabort = () => {
            reject(transaction.error);
        };
    });
}


/* =========================================
   05. SETTINGS DATABASE
========================================= */

function getSetting(key) {

    return new Promise((resolve, reject) => {

        if (!db) {
            reject(new Error("Database is not initialized."));
            return;
        }

        const transaction = db.transaction(
            SETTINGS_STORE,
            "readonly"
        );

        const request = transaction
            .objectStore(SETTINGS_STORE)
            .get(key);

        let value = "";

        request.onsuccess = () => {
            value = request.result?.value ?? "";
        };

        transaction.oncomplete = () => {
            resolve(value);
        };

        transaction.onerror = () => {
            reject(transaction.error);
        };

        transaction.onabort = () => {
            reject(transaction.error);
        };
    });
}


function saveSetting(key, value) {

    return new Promise((resolve, reject) => {

        if (!db) {
            reject(new Error("Database is not initialized."));
            return;
        }

        const transaction = db.transaction(
            SETTINGS_STORE,
            "readwrite"
        );

        transaction.objectStore(SETTINGS_STORE).put({
            key: key,
            value: value
        });

        transaction.oncomplete = () => {
            resolve();
        };

        transaction.onerror = () => {
            reject(transaction.error);
        };

        transaction.onabort = () => {
            reject(transaction.error);
        };
    });
}


/* =========================================
   06. COMMON HELPERS
========================================= */

function formatSize(bytes) {

    if (bytes < 1024) {
        return bytes + " B";
    }

    if (bytes < 1024 * 1024) {
        return (bytes / 1024).toFixed(2) + " KB";
    }

    if (bytes < 1024 * 1024 * 1024) {
        return (bytes / (1024 * 1024)).toFixed(2) + " MB";
    }

    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}


function setStatus(element, message, error = false) {

    if (!element) return;

    element.textContent = message;

    element.style.color = error
        ? "#ff647c"
        : "#22d6ff";
}


function isDuplicate(file, records, kind) {

    return records.some(record => {

        return record.kind === kind &&
            record.name === file.name &&
            record.size === file.size &&
            record.lastModified === file.lastModified &&
            record.type === file.type;
    });
}


/* Show a more useful storage error */

function getStorageError(error) {

    console.error("Storage error:", error);

    if (
        error?.name === "QuotaExceededError" ||
        error?.name === "NS_ERROR_DOM_QUOTA_REACHED"
    ) {
        return translate(
            "Browser storage is full. Free up storage space and try again.",
            "Browser Storage পূর্ণ। Storage খালি করে আবার চেষ্টা করুন।"
        );
    }

    if (error?.name === "DataCloneError") {
        return translate(
            "This file could not be stored by the browser.",
            "এই ফাইলটি Browser Storage-এ সংরক্ষণ করা যায়নি।"
        );
    }

    return translate(
        "Storage failed: " + (error?.message || "Unknown error"),
        "সংরক্ষণ ব্যর্থ: " + (error?.message || "অজানা সমস্যা")
    );
}


/* =========================================
   07. PICTURE STORAGE
========================================= */

const imageInput = document.getElementById("imageInput");
const imagePreview = document.getElementById("imagePreview");
const imageCount = document.getElementById("imageCount");
const clearPhotos = document.getElementById("clearPhotos");
const imageDropZone = document.getElementById("imageDropZone");
const photoStatus = document.getElementById("photoStatus");

let photos = [];
let photoURLs = [];

const allowedImages = [
    "image/jpeg",
    "image/png",
    "image/webp"
];


function updatePhotoCount() {

    const count = photos.length;

    imageCount.textContent = translate(
        `${count} Pictures Saved`,
        `${count.toLocaleString("bn-BD")} টি ছবি সংরক্ষিত`
    );
}


/* Add pictures */

async function addPhotos(files) {
    const selected = Array.from(files || []); if (!selected.length) return;
    if (!cloudReady || !currentCloudUser) { setStatus(photoStatus, "Cloud Account-এ Login করো এবং Supabase config ঠিক করো।", true); return; }
    let added = 0; let invalid = 0;
    try {
        for (const file of selected) {
            if (!allowedImages.includes(file.type)) { invalid++; continue; }
            const uploaded = await uploadToCloudinary(file);
            await saveCloudMetadata(file, "photo", uploaded); added++;
        }
        await loadPhotos();
        setStatus(photoStatus, `${added} টি ছবি Cloud-এ সংরক্ষিত হয়েছে।${invalid ? ` ${invalid} টি unsupported file বাদ।` : ""}`);
    } catch (error) { console.error(error); setStatus(photoStatus, error.message || "Picture upload failed.", true); }
    finally { if (imageInput) imageInput.value = ""; }
}

/* Load pictures */

async function loadPhotos() {
    photos = await getCloudMetadata("photo");
    renderPhotos();
}

/* Render pictures */

function renderPhotos() {

    photoURLs.forEach(url => URL.revokeObjectURL(url));

    photoURLs = [];

    imagePreview.innerHTML = "";

    photos.forEach((photo, index) => {

        const card = document.createElement("div");

        card.className = "image-card";


        // IMAGE

        const img = document.createElement("img");

        img.src = photo.cloudinary_url;
        img.alt = photo.name;
        img.loading = "lazy";


        // NUMBER

        const number = document.createElement("div");

        number.className = "image-number";

        number.textContent = translate(
            `Picture ${index + 1}`,
            `ছবি ${Number(index + 1).toLocaleString("bn-BD")}`
        );


        // FILE NAME

        const name = document.createElement("div");

        name.className = "image-name";
        name.textContent = photo.name;


        // DELETE BUTTON

        const remove = document.createElement("button");

        remove.className = "remove-image";
        remove.textContent = "×";

        remove.setAttribute(
            "aria-label",
            "Delete picture"
        );

        remove.addEventListener("click", async () => {

            try {

                await deleteCloudMetadata(photo.id);

                await loadPhotos();

                setStatus(
                    photoStatus,
                    translate(
                        "Picture deleted.",
                        "ছবি মুছে ফেলা হয়েছে।"
                    )
                );

            } catch (error) {

                console.error(error);

                setStatus(
                    photoStatus,
                    getStorageError(error),
                    true
                );
            }
        });


        card.append(
            img,
            number,
            name,
            remove
        );

        imagePreview.appendChild(card);

    });

    updatePhotoCount();
}


/* Image input */

imageInput.addEventListener("change", () => {

    addPhotos(imageInput.files);

});


/* Clear all pictures */

clearPhotos.addEventListener("click", async () => {

    if (!photos.length) return;

    const confirmed = confirm(
        translate(
            "Delete all saved pictures?",
            "সব সংরক্ষিত ছবি মুছে ফেলতে চান?"
        )
    );

    if (!confirmed) return;

    try {

        await clearCloudMetadata("photo");

        await loadPhotos();

        setStatus(
            photoStatus,
            translate(
                "All pictures deleted.",
                "সব ছবি মুছে ফেলা হয়েছে।"
            )
        );

    } catch (error) {

        console.error(error);

        setStatus(
            photoStatus,
            getStorageError(error),
            true
        );
    }

});


/* =========================================
   08. DOCUMENT STORAGE
========================================= */

const documentInput = document.getElementById("documentInput");
const documentList = document.getElementById("documentList");
const documentCount = document.getElementById("documentCount");
const clearDocuments = document.getElementById("clearDocuments");
const documentDropZone = document.getElementById("documentDropZone");
const documentStatus = document.getElementById("documentStatus");

let documents = [];

const allowedExtensions = [
    "pdf",
    "doc",
    "docx",
    "txt",
    "xls",
    "xlsx",
    "ppt",
    "pptx"
];


function getExtension(filename) {

    return filename.includes(".")
        ? filename.split(".").pop().toLowerCase()
        : "";
}


function updateDocumentCount() {

    const count = documents.length;

    documentCount.textContent = translate(
        `${count} Documents Saved`,
        `${count.toLocaleString("bn-BD")} টি ডকুমেন্ট সংরক্ষিত`
    );
}


/* Add documents */

async function addDocuments(files) {
    const selected = Array.from(files || []); if (!selected.length) return;
    if (!cloudReady || !currentCloudUser) { setStatus(documentStatus, "Cloud Account-এ Login করো এবং Supabase config ঠিক করো।", true); return; }
    let added = 0; let invalid = 0;
    try {
        for (const file of selected) {
            if (!allowedExtensions.includes(getExtension(file.name))) { invalid++; continue; }
            const uploaded = await uploadToCloudinary(file);
            await saveCloudMetadata(file, "document", uploaded); added++;
        }
        await loadDocuments();
        setStatus(documentStatus, `${added} টি ডকুমেন্ট Cloud-এ সংরক্ষিত হয়েছে।${invalid ? ` ${invalid} টি unsupported file বাদ।` : ""}`);
    } catch (error) { console.error(error); setStatus(documentStatus, error.message || "Document upload failed.", true); }
    finally { if (documentInput) documentInput.value = ""; }
}

/* Load documents */

async function loadDocuments() {
    documents = await getCloudMetadata("document");
    renderDocuments();
}

/* Render documents */

function renderDocuments() {

    documentList.innerHTML = "";

    documents.forEach(docRecord => {

        const card = document.createElement("div");

        card.className = "document-card";


        // DOCUMENT INFORMATION

        const info = document.createElement("div");

        info.className = "document-info";


        // ICON

        const icon = document.createElement("div");

        icon.className = "document-icon";

        const extension = getExtension(docRecord.name);

        icon.textContent =
            extension === "pdf" ? "📕" :
            extension === "txt" ? "📝" :
            "📄";


        // DETAILS

        const details = document.createElement("div");

        details.className = "document-details";


        const name = document.createElement("div");

        name.className = "document-name";
        name.textContent = docRecord.name;


        const size = document.createElement("div");

        size.className = "document-size";
        size.textContent = formatSize(docRecord.size);


        details.append(name, size);

        info.append(icon, details);


        // ACTIONS

        const actions = document.createElement("div");

        actions.className = "document-actions";


        // DOWNLOAD BUTTON

        const download = document.createElement("button");

        download.className = "document-btn download-btn";

        download.textContent = translate(
            "Download",
            "ডাউনলোড"
        );

        download.addEventListener("click", () => {

            const url = docRecord.cloudinary_url;

            const link = document.createElement("a");

            link.href = url;
            link.download = docRecord.name;

            document.body.appendChild(link);

            link.click();

            link.remove();

            

        });


        // DELETE BUTTON

        const remove = document.createElement("button");

        remove.className = "document-btn delete-btn";

        remove.textContent = translate(
            "Delete",
            "মুছুন"
        );

        remove.addEventListener("click", async () => {

            try {

                await deleteCloudMetadata(docRecord.id);

                await loadDocuments();

                setStatus(
                    documentStatus,
                    translate(
                        "Document deleted.",
                        "ডকুমেন্ট মুছে ফেলা হয়েছে।"
                    )
                );

            } catch (error) {

                console.error(error);

                setStatus(
                    documentStatus,
                    getStorageError(error),
                    true
                );
            }
        });


        actions.append(download, remove);

        card.append(info, actions);

        documentList.appendChild(card);

    });

    updateDocumentCount();
}


/* Document input */

documentInput.addEventListener("change", () => {

    addDocuments(documentInput.files);

});


/* Clear all documents */

clearDocuments.addEventListener("click", async () => {

    if (!documents.length) return;

    const confirmed = confirm(
        translate(
            "Delete all saved documents?",
            "সব সংরক্ষিত ডকুমেন্ট মুছে ফেলতে চান?"
        )
    );

    if (!confirmed) return;

    try {

        await clearCloudMetadata("document");

        await loadDocuments();

        setStatus(
            documentStatus,
            translate(
                "All documents deleted.",
                "সব ডকুমেন্ট মুছে ফেলা হয়েছে।"
            )
        );

    } catch (error) {

        console.error(error);

        setStatus(
            documentStatus,
            getStorageError(error),
            true
        );
    }

});


/* =========================================
   09. AI PROMPT / DIRECTION
========================================= */

const promptInput = document.getElementById("promptInput");
const characterCount = document.getElementById("characterCount");
const saveStatus = document.getElementById("saveStatus");
const clearPrompt = document.getElementById("clearPrompt");
const promptStatus = document.getElementById("promptStatus");

let promptSaveTimer = null;
let promptRevision = 0;
let promptSaveQueue = Promise.resolve();


function updateCharacterCount() {

    const count = promptInput.value.length;

    characterCount.textContent = translate(
        `${count.toLocaleString("en-US")} Characters`,
        `${count.toLocaleString("bn-BD")} অক্ষর`
    );
}


function updateSaveStatus(state) {

    saveStatus.classList.remove(
        "saving",
        "error"
    );

    if (state === "saving") {

        saveStatus.textContent = translate(
            "● Saving...",
            "● সংরক্ষণ হচ্ছে..."
        );

        saveStatus.classList.add("saving");

    } else if (state === "saved") {

        saveStatus.textContent = translate(
            "● Saved",
            "● সংরক্ষিত"
        );

    } else {

        saveStatus.textContent = translate(
            "● Save Failed",
            "● সংরক্ষণ ব্যর্থ"
        );

        saveStatus.classList.add("error");
    }
}


/* Save prompt */

function savePrompt() {

    const value = promptInput.value;

    const revision = ++promptRevision;

    updateSaveStatus("saving");

    promptSaveQueue = promptSaveQueue
        .catch(() => {})
        .then(() => saveSetting("aiPrompt", value))
        .then(() => {

            if (revision === promptRevision) {

                updateSaveStatus("saved");

                setStatus(
                    promptStatus,
                    translate(
                        "Your prompt is saved automatically.",
                        "আপনার Prompt স্বয়ংক্রিয়ভাবে সংরক্ষিত হয়েছে।"
                    )
                );
            }

        })
        .catch(error => {

            console.error("Prompt saving failed:", error);

            if (revision === promptRevision) {

                updateSaveStatus("error");

                setStatus(
                    promptStatus,
                    getStorageError(error),
                    true
                );
            }

        });

    return promptSaveQueue;
}


/* Automatic saving */

promptInput.addEventListener("input", () => {

    updateCharacterCount();

    updateSaveStatus("saving");

    clearTimeout(promptSaveTimer);

    promptSaveTimer = setTimeout(() => {

        savePrompt();

    }, 600);

});


/* Save when leaving text box */

promptInput.addEventListener("blur", () => {

    clearTimeout(promptSaveTimer);

    savePrompt();

});


/* Clear prompt */

clearPrompt.addEventListener("click", async () => {

    if (!promptInput.value) return;

    const confirmed = confirm(
        translate(
            "Clear and delete your saved prompt?",
            "আপনার সংরক্ষিত Prompt মুছে ফেলতে চান?"
        )
    );

    if (!confirmed) return;

    clearTimeout(promptSaveTimer);

    promptInput.value = "";

    updateCharacterCount();

    await savePrompt();

    setStatus(
        promptStatus,
        translate(
            "Prompt cleared.",
            "Prompt মুছে ফেলা হয়েছে।"
        )
    );

});


/* Load saved prompt */

async function loadPrompt() {

    const savedPrompt = await getSetting("aiPrompt");

    promptInput.value = savedPrompt || "";

    updateCharacterCount();

    updateSaveStatus("saved");
}


/* =========================================
   10. UPDATE ALL COUNTS
========================================= */

function updateCounts() {

    updatePhotoCount();

    updateDocumentCount();

    updateCharacterCount();
}


/* =========================================
   11. DRAG AND DROP
========================================= */

function setupDropZone(zone, callback) {

    if (!zone) return;

    zone.addEventListener("dragover", event => {

        event.preventDefault();

        zone.classList.add("drag-over");

    });


    zone.addEventListener("dragleave", event => {

        if (!zone.contains(event.relatedTarget)) {

            zone.classList.remove("drag-over");

        }

    });


    zone.addEventListener("drop", event => {

        event.preventDefault();

        zone.classList.remove("drag-over");

        callback(event.dataTransfer.files);

    });

}


setupDropZone(imageDropZone, addPhotos);

setupDropZone(documentDropZone, addDocuments);


/* =========================================
   12. INITIALIZE WEBSITE
========================================= */

async function initializeWebsite() {

    updateLanguage();

    updateTheme();

    try {

        await openDatabase();
        await loadPrompt();
        if (currentCloudUser) { await loadPhotos(); await loadDocuments(); }
        else { photos = []; documents = []; renderPhotos(); renderDocuments(); }

        setStatus(
            photoStatus,
            translate(
                "Your saved pictures are ready.",
                "আপনার সংরক্ষিত ছবিগুলো প্রস্তুত।"
            )
        );

        setStatus(
            documentStatus,
            translate(
                "Your saved documents are ready.",
                "আপনার সংরক্ষিত ডকুমেন্টগুলো প্রস্তুত।"
            )
        );

    } catch (error) {

        console.error("Initialization error:", error);

        updateSaveStatus("error");

        setStatus(
            photoStatus,
            getStorageError(error),
            true
        );

        setStatus(
            documentStatus,
            getStorageError(error),
            true
        );

    }

}


/* START WEBSITE */

initializeWebsite();


/* =========================================
   13. OPENROUTER AI GENERATION + COPY OUTPUT
   API key is kept on the Vercel server only.
========================================= */

const generateOutputButton = document.getElementById("generateOutput");
const outputFields = document.getElementById("outputFields");
const aiStatus = document.getElementById("aiStatus");
const copyAllOutputButton = document.getElementById("copyAllOutput");
const copyStatus = document.getElementById("copyStatus");
let latestGeneratedOutput = null;

function setAIStatus(message, isError = false) {
    aiStatus.textContent = message;
    aiStatus.style.color = isError ? "#ff647c" : "#22d6ff";
}

function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
        reader.onerror = () => reject(new Error("Could not read " + file.name));
        reader.readAsDataURL(file);
    });
}

async function extractPptxText(file) {
    if (!window.JSZip) throw new Error("PPTX reader did not load. Refresh the page.");
    const zip = await JSZip.loadAsync(file);
    const slideFiles = Object.keys(zip.files).filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort();
    const chunks = [];
    for (const name of slideFiles) {
        const xml = await zip.files[name].async("text");
        const doc = new DOMParser().parseFromString(xml, "application/xml");
        const words = Array.from(doc.getElementsByTagName("a:t")).map(node => node.textContent || "");
        if (words.length) chunks.push(words.join(" "));
    }
    return chunks.join("\n");
}

async function extractDocumentText(file) {
    const ext = getExtension(file.name);
    if (ext === "txt") return await file.text();
    if (ext === "docx") {
        if (!window.mammoth) throw new Error("DOCX reader did not load. Refresh the page.");
        const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
        return result.value || "";
    }
    if (ext === "xlsx" || ext === "xls") {
        if (!window.XLSX) throw new Error("Excel reader did not load. Refresh the page.");
        const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
        return workbook.SheetNames.map(sheetName => {
            return "Sheet: " + sheetName + "\n" + XLSX.utils.sheet_to_csv(workbook.Sheets[sheetName]);
        }).join("\n\n");
    }
    if (ext === "pptx") return await extractPptxText(file);
    if (ext === "pdf") return null; // Send PDF bytes to OpenRouter for document understanding.
    if (ext === "doc" || ext === "ppt") {
        throw new Error(file.name + ": পুরোনো DOC/PPT format সরাসরি পড়া যাচ্ছে না। DOCX/PPTX বা PDF করে Upload করুন।");
    }
    throw new Error(file.name + ": এই ফাইলের format supported নয়।");
}

const LARGE_TEXT_THRESHOLD = 200 * 1024; // 200 KB: offload huge text to Blob to avoid 4.5 MB JSON limit
const MAX_IMAGE_DIMENSION = 2048;
const IMAGE_COMPRESS_THRESHOLD = 2 * 1024 * 1024; // 2 MB

async function optimizeImageForAI(blob, mimeType) {
    if (!blob || !mimeType.startsWith("image/")) {
        return { blob, mimeType };
    }
    if (blob.size <= IMAGE_COMPRESS_THRESHOLD) {
        return { blob, mimeType };
    }
    try {
        const bitmap = await createImageBitmap(blob);
        const maxSide = Math.max(bitmap.width, bitmap.height);
        const scale = maxSide > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / maxSide : 1;
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(bitmap, 0, 0, width, height);
        bitmap.close?.();
        const optimized = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.85));
        if (optimized && optimized.size < blob.size) {
            return { blob: optimized, mimeType: "image/jpeg" };
        }
    } catch (error) {
        console.warn("Image optimization skipped:", error);
    }
    return { blob, mimeType };
}

async function buildAIParts(onProgress) {
    const parts = [];
    const currentPhotos = photos.slice();
    const currentDocuments = documents.slice();
    const totalFiles = currentPhotos.length + currentDocuments.length;
    let processedFiles = 0;
    let blobUploader = null;

    // Large binary files and huge extracted text go directly from the browser to Vercel Blob.
    // They do not pass through the Vercel Function request body (avoiding the 4.5 MB limit).
    async function uploadForAI(blob, name, mimeType) {
        if (!blobUploader) {
            const mod = await import("https://esm.sh/@vercel/blob@2.0.0/client");
            blobUploader = mod.upload;
        }
        const safeName = String(name || "file").replace(/[^a-zA-Z0-9._-]/g, "_");
        const pathname = `openrouter-input/${Date.now()}-${Math.random().toString(36).slice(2)}-${safeName}`;
        const contentType = mimeType || blob.type || "application/octet-stream";
        const result = await blobUploader(pathname, blob, {
            access: "public",
            handleUploadUrl: "/api/upload",
            contentType
        });
        return { url: result.url, mimeType: contentType, name: String(name || "file") };
    }

    const report = (label) => {
        if (typeof onProgress === "function") {
            onProgress(processedFiles, totalFiles, label);
        }
    };

    for (const photo of currentPhotos) {
        processedFiles++;
        report(photo.name || "picture");
        const sourceBlob = photo.blob || await fetch(photo.cloudinary_url).then(response => { if (!response.ok) throw new Error("ছবি পড়া যায়নি: " + photo.name); return response.blob(); });
        const originalMime = photo.mime_type || photo.type || sourceBlob.type || "image/jpeg";
        const prepared = await optimizeImageForAI(sourceBlob, originalMime);
        const uploaded = await uploadForAI(
            prepared.blob,
            photo.name || "picture",
            prepared.mimeType
        );
        parts.push({ cloudFile: { mimeType: uploaded.mimeType, url: uploaded.url, name: uploaded.name } });
    }

    for (const record of currentDocuments) {
        processedFiles++;
        report(record.name || "document");
        const sourceBlob = record.blob || await fetch(record.cloudinary_url).then(response => { if (!response.ok) throw new Error("ডকুমেন্ট পড়া যায়নি: " + record.name); return response.blob(); });
        const file = new File([sourceBlob], record.name, { type: record.mime_type || record.type || sourceBlob.type });
        const extracted = await extractDocumentText(file);
        if (extracted !== null) {
            if (!extracted.trim()) continue;
            const textPayload = "\nDOCUMENT: " + file.name + "\n" + extracted;
            const textBytes = new Blob([textPayload], { type: "text/plain" });
            if (textBytes.size > LARGE_TEXT_THRESHOLD) {
                const uploaded = await uploadForAI(textBytes, file.name + ".txt", "text/plain");
                parts.push({ cloudFile: { mimeType: uploaded.mimeType, url: uploaded.url, name: file.name } });
            } else {
                parts.push({ text: textPayload });
            }
        } else {
            const uploaded = await uploadForAI(file, file.name, "application/pdf");
            parts.push({ cloudFile: { mimeType: uploaded.mimeType, url: uploaded.url, name: uploaded.name } });
        }
    }
    return { parts, uploadForAI };
}

function safeString(value) {
    if (Array.isArray(value)) return value.join(", ");
    if (value === null || value === undefined) return "";
    return String(value);
}

function createOutputField(label, value, copyable = true) {
    const row = document.createElement("div");
    row.className = "output-field";
    const fieldLabel = document.createElement("label");
    fieldLabel.textContent = label;
    const input = document.createElement("input");
    input.className = "output-value";
    input.type = "text";
    input.readOnly = true;
    input.value = safeString(value);
    input.placeholder = "OpenRouter AI output will appear here...";
    input.title = input.value;
    row.append(fieldLabel, input);
    if (copyable) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "field-copy-btn";
        button.textContent = "Copy";
        button.disabled = !input.value.trim();
        button.addEventListener("click", async () => {
            try { await navigator.clipboard.writeText(input.value); button.textContent = "Copied"; setTimeout(() => button.textContent = "Copy", 1200); }
            catch { input.select(); document.execCommand("copy"); button.textContent = "Copied"; setTimeout(() => button.textContent = "Copy", 1200); }
        });
        row.appendChild(button);
    } else {
        const spacer = document.createElement("span");
        spacer.textContent = "";
        row.appendChild(spacer);
    }
    return row;
}

function createArrayFields(title, values, maxCount) {
    const wrapper = document.createElement("div");
    wrapper.className = "output-array-row";
    const heading = document.createElement("h3");
    heading.className = "output-subheading";
    heading.textContent = title;
    wrapper.appendChild(heading);
    const list = Array.isArray(values) ? values.slice(0, maxCount) : [];
    if (!list.length) list.push("");
    list.forEach((value, index) => wrapper.appendChild(createOutputField(title + " " + (index + 1), value, true)));
    return wrapper;
}

function renderAIOutput(data) {
    latestGeneratedOutput = data;
    outputFields.replaceChildren();
    outputFields.append(
        createOutputField("1. Area", data.area),
        createOutputField("2. Listing Name", data.listingName),
        createOutputField("3. In Business Since", data.businessSince),
        createOutputField("4. Address", data.address)
    );
    outputFields.appendChild(createArrayFields("5. Categories", data.categories, 5));
    outputFields.appendChild(createOutputField("6. Phone Number", data.phoneNumber));
    outputFields.appendChild(createArrayFields("7. Services", data.services, 7));
    outputFields.appendChild(createArrayFields("8. Facilities", data.facilities, 7));
    outputFields.appendChild(createOutputField("9. Payment Methods", data.paymentMethods));
    outputFields.appendChild(createOutputField("10. Open and Close Time", data.openingHours, false));
    copyAllOutputButton.disabled = false;
    document.getElementById("outputSection").scrollIntoView({ behavior: "smooth", block: "start" });
}

// Show every output field immediately when the page loads.
function renderEmptyOutput() {
    latestGeneratedOutput = null;
    outputFields.replaceChildren();
    outputFields.append(
        createOutputField("1. Area", ""),
        createOutputField("2. Listing Name", ""),
        createOutputField("3. In Business Since", ""),
        createOutputField("4. Address", "")
    );
    outputFields.appendChild(createArrayFields("5. Categories", [], 5));
    outputFields.appendChild(createOutputField("6. Phone Number", ""));
    outputFields.appendChild(createArrayFields("7. Services", [], 7));
    outputFields.appendChild(createArrayFields("8. Facilities", [], 7));
    outputFields.appendChild(createOutputField("9. Payment Methods", ""));
    outputFields.appendChild(createOutputField("10. Open and Close Time", "", false));
    copyAllOutputButton.disabled = true;
}

renderEmptyOutput();

function getCopyAllText(data) {
    const lines = [
        "Area: " + safeString(data.area),
        "Listing Name: " + safeString(data.listingName),
        "In Business Since: " + safeString(data.businessSince),
        "Address: " + safeString(data.address),
        "Categories: " + safeString(data.categories),
        "Phone Number: " + safeString(data.phoneNumber),
        "Services: " + safeString(data.services),
        "Facilities: " + safeString(data.facilities),
        "Payment Methods: " + safeString(data.paymentMethods)
    ];
    return lines.join("\n");
}

generateOutputButton.addEventListener("click", async () => {
    if (!photos.length && !documents.length && !promptInput.value.trim()) {
        setAIStatus("আগে অন্তত একটি Picture, Document অথবা Prompt যোগ করুন।", true);
        return;
    }
    generateOutputButton.disabled = true;
    generateOutputButton.textContent = "Generating...";
    setAIStatus("ফাইল Cloud Storage-এ Upload হচ্ছে, তারপর OpenRouter AI বিশ্লেষণ করবে...");
    try {
        const { parts, uploadForAI } = await buildAIParts((done, total, label) => {
            setAIStatus(`ফাইল প্রস্তুত ও Upload হচ্ছে (${done}/${total}): ${label}`);
        });
        const userPrompt = promptInput.value.trim();
        const instructions = `User instructions:\n${userPrompt || "Extract the recommended business listing information from all supplied pictures and documents."}\n\nReturn strictly valid JSON with keys: area, listingName, businessSince, address, categories (3 to 5 recommended strings if evidence supports them), phoneNumber, services (up to 7 strings), facilities (up to 7 strings), paymentMethods, openingHours. Leave missing values empty ("") or [].`;
        const instructionBlob = new Blob([instructions], { type: "text/plain" });
        if (instructionBlob.size > LARGE_TEXT_THRESHOLD) {
            const uploadedPrompt = await uploadForAI(instructionBlob, "user-instructions.txt", "text/plain");
            parts.push({ cloudFile: { mimeType: uploadedPrompt.mimeType, url: uploadedPrompt.url, name: "User Instructions" } });
        } else {
            parts.push({ text: instructions });
        }
        setAIStatus("OpenRouter AI সব Picture, Document এবং Text বিশ্লেষণ করছে...");
        const response = await fetch("/api/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ parts })
        });
        const rawText = await response.text();
        let result = null;
        try {
            result = rawText ? JSON.parse(rawText) : {};
        } catch {
            throw new Error(`Server error (${response.status}): ${rawText.slice(0, 160) || "Invalid server response."}`);
        }
        if (!response.ok) throw new Error(result?.error || `OpenRouter request failed (${response.status}).`);
        renderAIOutput(result.data);
        setAIStatus("Output সফলভাবে তৈরি হয়েছে। যাচাই করে নিন।");
    } catch (error) {
        console.error("OpenRouter generation error:", error);
        setAIStatus(error.message || "Output তৈরি করা যায়নি।", true);
    } finally {
        generateOutputButton.disabled = false;
        generateOutputButton.textContent = "✨ Generate with OpenRouter AI";
    }
});

copyAllOutputButton.addEventListener("click", async () => {
    if (!latestGeneratedOutput) return;
    try {
        await navigator.clipboard.writeText(getCopyAllText(latestGeneratedOutput));
        copyStatus.textContent = "১–৯ নম্বর Copy হয়েছে!";
    } catch (error) {
        copyStatus.textContent = "Copy failed. Browser clipboard permission check করুন।";
    }
});
