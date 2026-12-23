import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/9.22.0/firebase-auth.js";
import { getFirestore, doc, getDoc, getDocs, collection, query, where, addDoc, serverTimestamp, setDoc, updateDoc, onSnapshot, orderBy, limit, startAfter, deleteDoc } from "https://www.gstatic.com/firebasejs/9.22.0/firebase-firestore.js";

// --- FIREBASE CONFIGURATION ---
// USER: Replace this with your actual Firebase config from Firebase Console
const firebaseConfig = {
    apiKey: "AIzaSyAms0n2b5VupXg0p2TLmurKVbkNfmsvO4o",
    authDomain: "bolt-c4541.firebaseapp.com",
    projectId: "bolt-c4541",
    storageBucket: "bolt-c4541.firebasestorage.app",
    messagingSenderId: "201013485226",
    appId: "1:201013485226:web:ad577cfbcac783c5983ad3"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// --- UI ELEMENTS ---
const loginScreen = document.getElementById('login-screen');
const mainDashboard = document.getElementById('main-dashboard');
const loginBtn = document.getElementById('login-btn');
const logoutBtnNav = document.getElementById('logout-btn-nav');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const loginError = document.getElementById('login-error');

const tabs = document.querySelectorAll('.nav-links li[data-tab]');
const tabContents = document.querySelectorAll('.tab-content');

let currentUserData = null;

// --- AUTH LOGIC ---
loginBtn.addEventListener('click', async () => {
    const email = emailInput.value;
    const password = passwordInput.value;
    if (!email || !password) {
        loginError.innerText = "يرجى إدخال البريد وكلمة المرور";
        return;
    }
    loginBtn.disabled = true;
    loginBtn.innerText = "جاري الدخول...";
    try {
        await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
        loginError.innerText = "بيانات الدخول غير صحيحة!";
        loginBtn.disabled = false;
        loginBtn.innerText = "دخول";
    }
});

logoutBtnNav.addEventListener('click', () => {
    signOut(auth).then(() => {
        location.reload();
    });
});

onAuthStateChanged(auth, async (user) => {
    try {
        if (user) {
            console.log("User detected:", user.uid);
            
            // Show dashboard IMMEDIATELY without waiting for Firestore
            loginScreen.classList.add('hidden');
            mainDashboard.classList.remove('hidden');
            
            // Start loading data in background
            getDoc(doc(db, "users", user.uid)).then((userDoc) => {
                if (userDoc.exists()) {
                    currentUserData = userDoc.data();
                } else {
                    currentUserData = { name: "مستخدم", role: "reseller" };
                }
                setupDashboard();
            }).catch(e => {
                console.warn("Background data load error:", e);
                currentUserData = { name: "مستخدم", role: "reseller" };
                setupDashboard();
            });

        } else {
            loginScreen.classList.remove('hidden');
            mainDashboard.classList.add('hidden');
        }
    } catch (e) {
        console.error("Auth State Error:", e);
    }
});

function setupDashboard() {
    document.getElementById('welcome-user').innerText = `مرحباً، ${currentUserData.name || 'مستخدم'}`;
    document.getElementById('user-role-badge').innerText = currentUserData.role === 'admin' ? 'ADMIN' : 'RESELLER';

    if (currentUserData.role === 'admin') {
        document.getElementById('resellers-tab-link').classList.remove('hidden');
        document.getElementById('trial-option-container').classList.remove('hidden');
        loadResellers();
    }

    loadStats();
    loadKeys();
    setupTabSwitching();
}

// --- TAB SWITCHING ---
function setupTabSwitching() {
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const target = tab.getAttribute('data-tab');
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            tabContents.forEach(c => c.classList.remove('active'));
            document.getElementById(`${target}-tab`).classList.add('active');
            if (target === 'keys') loadKeys();
            if (target === 'dashboard') loadStats();
        });
    });
}

// --- KEY GENERATION LOGIC ---
const generateBtn = document.getElementById('generate-keys-btn');
generateBtn.addEventListener('click', async () => {
    const duration = parseInt(document.getElementById('key-duration').value);
    const count = parseInt(document.getElementById('key-count').value);
    const isTrial = document.getElementById('is-trial-checkbox')?.checked || false;
    
    generateBtn.disabled = true;
    generateBtn.innerText = "جاري التوليد...";

    try {
        let lastKey = "";
        for (let i = 0; i < count; i++) {
            const keyVal = generateKeyString();
            lastKey = keyVal;
            await addDoc(collection(db, "keys"), {
                key: keyVal,
                duration: duration,
                status: isTrial ? "active" : "unused",
                reseller_uid: auth.currentUser.uid,
                reseller_name: currentUserData.name || "Unknown",
                is_trial: isTrial,
                hwid: null,
                activated_at: isTrial ? serverTimestamp() : null,
                expiry_date: isTrial ? new Date(Date.now() + duration * 24 * 60 * 60 * 1000) : null,
                created_at: serverTimestamp()
            });
        }

        await loadKeys();
        await loadStats();

        // Show result modal
        document.getElementById('result-duration').innerText = `${duration} Days Plan | Max 1000 Device(s)`;
        document.getElementById('generated-key-display').innerText = count > 1 ? `${count} Keys Generated` : lastKey;
        document.getElementById('key-result-modal').classList.remove('hidden');

    } catch (error) {
        console.error("Generation failed:", error);
        alert("فشل التوليد: " + error.message);
    } finally {
        generateBtn.disabled = false;
        generateBtn.innerText = "توليد";
    }
});

function generateKeyString() {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    let key = "AIzaSy";
    for (let i = 0; i < 33; i++) {
        key += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return key;
}

// --- DATA LOADING ---
async function loadStats() {
    try {
        const coll = collection(db, "keys");
        let qTotal, qActive, qUnused;
        
        if (currentUserData.role === 'admin') {
            qTotal = query(coll);
            qActive = query(coll, where("status", "==", "active"));
            qUnused = query(coll, where("status", "==", "unused"));
        } else {
            qTotal = query(coll, where("reseller_uid", "==", auth.currentUser.uid));
            qActive = query(coll, where("reseller_uid", "==", auth.currentUser.uid), where("status", "==", "active"));
            qUnused = query(coll, where("reseller_uid", "==", auth.currentUser.uid), where("status", "==", "unused"));
        }

        const totalSnap = await getDocs(qTotal);
        document.getElementById('stat-total-keys').innerText = totalSnap.size;

        const activeSnap = await getDocs(qActive);
        document.getElementById('stat-active-keys').innerText = activeSnap.size;

        const unusedSnap = await getDocs(qUnused);
        document.getElementById('stat-unused-keys').innerText = unusedSnap.size;
    } catch (e) {
        console.warn("Stats error:", e);
    }
}

let lastVisible = null;
let currentPage = 1;
const pageSize = 20;

async function loadKeys(direction = 'initial') {
    const keysList = document.getElementById('keys-list');
    const baseColl = collection(db, "keys");
    const searchQuery = document.getElementById('search-key-input').value.trim();

    let q;
    if (searchQuery) {
        q = query(baseColl, where("key", "==", searchQuery));
    } else {
        if (currentUserData.role === 'admin') {
            q = query(baseColl, orderBy("created_at", "desc"), limit(pageSize));
        } else {
            q = query(baseColl, where("reseller_uid", "==", auth.currentUser.uid), orderBy("created_at", "desc"), limit(pageSize));
        }
        
        if (direction === 'next' && lastVisible) {
            q = query(q, startAfter(lastVisible));
        }
    }

    try {
        const snapshot = await getDocs(q);
        if (snapshot.empty && direction === 'initial') {
            keysList.innerHTML = "<tr><td colspan='6' style='text-align:center;'>لا توجد مفاتيح</td></tr>";
            return;
        }

        if (!snapshot.empty) {
            lastVisible = snapshot.docs[snapshot.docs.length - 1];
            if (direction === 'initial') keysList.innerHTML = "";
            
            snapshot.forEach(docSnap => {
                const data = docSnap.data();
                const row = document.createElement('tr');
                row.setAttribute('data-id', docSnap.id);
                row.style.cursor = "pointer";
                row.innerHTML = `
                    <td style="font-family: monospace; color: var(--primary-color); font-size: 0.8rem;">${data.key}</td>
                    <td>${data.duration} يوم</td>
                    <td><span class="status-pill ${data.status}">${data.status === 'active' ? 'نشط' : (data.status === 'blocked' ? 'محظور' : 'غير مستخدم')}</span></td>
                    <td>${data.hwid || 'N/A'}</td>
                    <td>${data.expiry_date ? new Date(data.expiry_date.seconds * 1000 || data.expiry_date).toLocaleDateString() : 'غير نشط'}</td>
                    <td><button class="delete-btn" data-id="${docSnap.id}"><i class="fas fa-trash"></i></button></td>
                `;
                keysList.appendChild(row);
            });
        }
    } catch (e) {
        console.error("Load Keys Error:", e);
    }
}

// Event Delegation for Delete and Edit
document.getElementById('keys-list').addEventListener('click', async (e) => {
    const deleteBtn = e.target.closest('.delete-btn');
    const row = e.target.closest('tr');
    
    if (deleteBtn) {
        const id = deleteBtn.getAttribute('data-id');
        if (confirm("هل أنت متأكد من حذف هذا المفتاح؟")) {
            try {
                await deleteDoc(doc(db, "keys", id));
                loadKeys();
                loadStats();
            } catch (err) {
                alert("فشل الحذف");
            }
        }
        return;
    }

    // If clicking anywhere else in the row, open edit modal
    if (row) {
        const keyId = row.getAttribute('data-id');
        openEditModal(keyId);
    }
});

let currentEditingKeyId = null;
const editModal = document.getElementById('edit-key-modal');

async function openEditModal(id) {
    currentEditingKeyId = id;
    const keyDoc = await getDoc(doc(db, "keys", id));
    if (keyDoc.exists()) {
        const data = keyDoc.data();
        document.getElementById('edit-key-val').value = data.key;
        document.getElementById('edit-key-status').value = data.status;
        editModal.classList.remove('hidden');
    }
}

document.getElementById('edit-modal-cancel').addEventListener('click', () => editModal.classList.add('hidden'));

document.getElementById('reset-hwid-btn').addEventListener('click', async () => {
    if (confirm("هل تريد مسح HWID الحالي لهذا المفتاح؟ (استرداد)")) {
        try {
            await updateDoc(doc(db, "keys", currentEditingKeyId), {
                hwid: null,
                status: "unused"
            });
            alert("تم مسح HWID بنجاح");
            loadKeys();
        } catch (e) { alert("فشل المسح"); }
    }
});

document.getElementById('edit-modal-confirm').addEventListener('click', async () => {
    const newStatus = document.getElementById('edit-key-status').value;
    try {
        await updateDoc(doc(db, "keys", currentEditingKeyId), {
            status: newStatus
        });
        editModal.classList.add('hidden');
        loadKeys();
    } catch (e) { alert("فشل الحفظ"); }
});

// Search and Pagination
document.getElementById('search-btn').addEventListener('click', () => loadKeys());
document.getElementById('next-page-btn').addEventListener('click', () => {
    currentPage++;
    document.getElementById('page-number').innerText = `الصفحة ${currentPage}`;
    loadKeys('next');
});

// Trial 24h Button
document.getElementById('generate-trial-btn').addEventListener('click', async () => {
    const btn = document.getElementById('generate-trial-btn');
    btn.disabled = true;
    btn.innerText = "جاري التوليد...";
    
    try {
        const keyVal = generateKeyString();
        await addDoc(collection(db, "keys"), {
            key: keyVal,
            duration: 1,
            status: "active",
            reseller_uid: auth.currentUser.uid,
            reseller_name: currentUserData.name || "Unknown",
            is_trial: true,
            hwid: null,
            max_devices: 10000000,
            activated_at: serverTimestamp(),
            expiry_date: new Date(Date.now() + 24 * 60 * 60 * 1000),
            created_at: serverTimestamp()
        });
        
        document.getElementById('result-duration').innerText = "24 Hours Trial | Max 10M Devices";
        document.getElementById('generated-key-display').innerText = keyVal;
        document.getElementById('key-result-modal').classList.remove('hidden');
        loadKeys();
        loadStats();
    } catch (e) { alert("فشل التوليد"); }
    finally {
        btn.disabled = false;
        btn.innerText = "تجربة 24 ساعة";
    }
});

// Stop All Button
document.getElementById('stop-all-btn').addEventListener('click', async () => {
    if (!confirm("هل أنت متأكد من إيقاف جميع مفاتيحك؟ سيتم حظر الجميع.")) return;
    
    const q = query(collection(db, "keys"), where("reseller_uid", "==", auth.currentUser.uid));
    const snap = await getDocs(q);
    
    let count = 0;
    for (const docSnap of snap.docs) {
        await updateDoc(doc(db, "keys", docSnap.id), { status: "blocked" });
        count++;
    }
    alert(`تم إيقاف ${count} مفتاح بنجاح.`);
    loadKeys();
    loadStats();
});

// Modals Logic
document.getElementById('close-result-btn').addEventListener('click', () => {
    document.getElementById('key-result-modal').classList.add('hidden');
});

document.getElementById('copy-key-btn-real').addEventListener('click', () => {
    const key = document.getElementById('generated-key-display').innerText;
    navigator.clipboard.writeText(key);
    const btn = document.getElementById('copy-key-btn-real');
    const originalText = btn.innerHTML;
    btn.innerHTML = '<i class="fas fa-check"></i> تم النسخ';
    btn.style.background = "#00e676";
    setTimeout(() => {
        btn.innerHTML = originalText;
        btn.style.background = "#ff7800";
    }, 2000);
});

async function loadResellers() {
    const q = query(collection(db, "users"), where("role", "==", "reseller"));
    const resellerList = document.getElementById('reseller-list');
    
    onSnapshot(q, (snapshot) => {
        resellerList.innerHTML = "";
        snapshot.forEach(docSnap => {
            const data = docSnap.data();
            const row = document.createElement('tr');
            row.innerHTML = `
                <td>${data.name}</td>
                <td>${data.email}</td>
                <td><span id="count-${docSnap.id}">...</span></td>
                <td><button class="delete-btn" data-id="${docSnap.id}">حذف</button></td>
            `;
            resellerList.appendChild(row);
            updateResellerKeyCount(docSnap.id);
        });
    });
}

async function updateResellerKeyCount(uid) {
    const q = query(collection(db, "keys"), where("reseller_uid", "==", uid));
    const snap = await getDocs(q);
    const el = document.getElementById(`count-${uid}`);
    if (el) el.innerText = snap.size;
}

const modalOverlay = document.getElementById('modal-overlay');
document.getElementById('add-reseller-btn').addEventListener('click', () => modalOverlay.classList.remove('hidden'));
document.getElementById('modal-cancel').addEventListener('click', () => modalOverlay.classList.add('hidden'));

document.getElementById('modal-confirm').addEventListener('click', async () => {
    const name = document.getElementById('new-reseller-name').value;
    const email = document.getElementById('new-reseller-email').value;
    const pass = document.getElementById('new-reseller-password').value;

    if (!name || !email || !pass) return alert("يرجى ملء جميع الحقول");
    
    try {
        // In a real app, you'd use a Cloud Function to create the Auth user.
        // Here we just save the record to Firestore as per original logic.
        await addDoc(collection(db, "users"), {
            name: name,
            email: email,
            role: "reseller",
            created_at: serverTimestamp()
        });
        alert("تمت إضافة بيانات الموزع. يرجى إنشاء الحساب يدوياً في Firebase Auth.");
        modalOverlay.classList.add('hidden');
    } catch (e) {
        alert("خطأ في الإضافة");
    }
});
