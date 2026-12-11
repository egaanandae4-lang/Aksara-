/* AKSARA - Supabase sync adapter
   Menyinkronkan data localStorage aplikasi ke tabel public.app_data.
   Login diperlukan agar data setiap pengguna terpisah.
*/
(() => {
  const config = window.AKSA_SUPABASE_CONFIG || {};
  const validConfig = config.url && config.anonKey &&
    !config.url.includes("PROJECT-REF") &&
    !config.anonKey.includes("PASTE_");

  const authBox = document.createElement("section");
  authBox.id = "aksa-cloud-auth";
  authBox.style.cssText = "max-width:760px;margin:18px auto;padding:16px;border:1px solid #3498db;border-radius:12px;background:var(--container-bg,#fff);color:var(--text-color,#333)";
  authBox.innerHTML = `
    <h3 style="margin-top:0">☁️ Akun & Sinkronisasi Aksara</h3>
    <p id="aksa-cloud-status" style="margin:8px 0">Menyiapkan koneksi database...</p>
    <div id="aksa-auth-form">
      <input id="aksa-email" type="email" placeholder="Email" autocomplete="email"
        style="padding:10px;margin:4px;max-width:100%;width:230px">
      <input id="aksa-password" type="password" placeholder="Password (min. 6 karakter)" autocomplete="current-password"
        style="padding:10px;margin:4px;max-width:100%;width:230px">
      <button id="aksa-signin" type="button">Masuk</button>
      <button id="aksa-signup" type="button">Daftar</button>
    </div>
    <button id="aksa-signout" type="button" style="display:none">Keluar</button>
    <small style="display:block;margin-top:8px">Data akun disimpan terpisah. Gunakan email dan password yang sama di perangkat lain.</small>`;
  document.addEventListener("DOMContentLoaded", () => {
    document.body.prepend(authBox);
  });

  if (!validConfig || !window.supabase) {
    const status = () => document.getElementById("aksa-cloud-status");
    document.addEventListener("DOMContentLoaded", () => {
      if (status()) status().textContent =
        "Koneksi belum diatur. Isi URL dan anon key pada file supabase-config.js, lalu muat ulang website.";
    });
    return;
  }

  const client = window.supabase.createClient(config.url, config.anonKey);
  const statusEl = () => document.getElementById("aksa-cloud-status");
  const formEl = () => document.getElementById("aksa-auth-form");
  const signoutEl = () => document.getElementById("aksa-signout");
  let currentUser = null;
  let syncing = false;
  let ready = false;

  const excludedKeys = new Set(["theme"]);
  const isAppKey = key => key && !excludedKeys.has(key);

  async function saveKey(key, value) {
    if (!ready || !currentUser || syncing || !isAppKey(key)) return;
    const { error } = await client.from("app_data").upsert({
      user_id: currentUser.id,
      data_key: key,
      data_value: value,
      updated_at: new Date().toISOString()
    }, { onConflict: "user_id,data_key" });
    if (error) console.error("Supabase save error:", error.message);
  }

  async function restoreData(user) {
    ready = false;
    const { data, error } = await client.from("app_data")
      .select("data_key,data_value").eq("user_id", user.id);
    if (error) throw error;
    syncing = true;
    (data || []).forEach(row => {
      if (isAppKey(row.data_key)) {
        localStorage.setItem(row.data_key, JSON.stringify(row.data_value));
      }
    });
    syncing = false;
    currentUser = user;
    ready = true;
  }

  async function refreshSession(session) {
    if (session && session.user) {
      try {
        await restoreData(session.user);
        statusEl().textContent = "Terhubung sebagai " + session.user.email + ". Data tersinkron ke Supabase.";
        formEl().style.display = "none";
        signoutEl().style.display = "inline-block";
        // Muat ulang agar semua komponen membaca data cloud yang baru dipulihkan.
        if (!sessionStorage.getItem("aksa-cloud-restored")) {
          sessionStorage.setItem("aksa-cloud-restored", "1");
          location.reload();
        }
      } catch (e) {
        statusEl().textContent = "Gagal memuat data: " + e.message;
      }
    } else {
      currentUser = null;
      ready = false;
      statusEl().textContent = "Belum masuk. Masuk atau daftar untuk menyimpan data di cloud.";
      formEl().style.display = "block";
      signoutEl().style.display = "none";
    }
  }

  const originalSetItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function(key, value) {
    originalSetItem.call(this, key, value);
    if (this === localStorage && isAppKey(key)) {
      let parsed = value;
      try { parsed = JSON.parse(value); } catch (_) {}
      saveKey(key, parsed);
    }
  };

  const originalRemoveItem = Storage.prototype.removeItem;
  Storage.prototype.removeItem = function(key) {
    originalRemoveItem.call(this, key);
    if (this === localStorage && ready && currentUser && isAppKey(key)) {
      client.from("app_data").delete()
        .eq("user_id", currentUser.id).eq("data_key", key)
        .then(({error}) => { if (error) console.error(error.message); });
    }
  };

  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("aksa-signin").addEventListener("click", async () => {
      const email = document.getElementById("aksa-email").value.trim();
      const password = document.getElementById("aksa-password").value;
      statusEl().textContent = "Sedang masuk...";
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) statusEl().textContent = "Gagal masuk: " + error.message;
      else await refreshSession(data.session);
    });
    document.getElementById("aksa-signup").addEventListener("click", async () => {
      const email = document.getElementById("aksa-email").value.trim();
      const password = document.getElementById("aksa-password").value;
      if (password.length < 6) {
        statusEl().textContent = "Password minimal 6 karakter.";
        return;
      }
      statusEl().textContent = "Membuat akun...";
      const { data, error } = await client.auth.signUp({ email, password });
      if (error) statusEl().textContent = "Gagal daftar: " + error.message;
      else if (!data.session) statusEl().textContent = "Akun dibuat. Periksa email untuk verifikasi, lalu masuk.";
      else await refreshSession(data.session);
    });
    signoutEl().addEventListener("click", async () => {
      await client.auth.signOut();
      sessionStorage.removeItem("aksa-cloud-restored");
      location.reload();
    });
    client.auth.getSession().then(({data}) => refreshSession(data.session));
    client.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        currentUser = null; ready = false;
      }
    });
  });
})();
