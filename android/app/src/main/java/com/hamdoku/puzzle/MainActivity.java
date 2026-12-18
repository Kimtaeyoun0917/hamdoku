package com.hamdoku.puzzle;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends Activity {

    private static final String VIRTUAL_HOST = "hamdoku.app.local";
    private static final String START_URL = "https://" + VIRTUAL_HOST + "/index.html";

    private static final String[] REMOTE_BASES = new String[]{
            "https://kimtaeyoun0917.github.io/hamdoku/",
            "https://raw.githubusercontent.com/Kimtaeyoun0917/hamdoku/main/www/"
    };

    private WebView webView;
    private File otaDir;
    private volatile int activeWebBuild = 1;
    private volatile String activeVersion = "1.0.0";
    private int apkVersionCode = 1;
    private String apkVersionName = "1.0.0";

    private final ExecutorService otaExecutor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean otaRunning = new AtomicBoolean(false);

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        otaDir = new File(getFilesDir(), "ota_www");
        initVersionState();

        webView = new WebView(this);
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.setWebChromeClient(new WebChromeClient());
        webView.addJavascriptInterface(new HamDokuBridge(), "HamDokuNative");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && VIRTUAL_HOST.equalsIgnoreCase(uri.getHost())) {
                    return serveLocalOrOtaAsset(uri.getPath());
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && !VIRTUAL_HOST.equalsIgnoreCase(uri.getHost())) {
                    openBrowser(uri.toString());
                    return true;
                }
                return false;
            }
        });

        webView.loadUrl(START_URL);
        triggerOtaUpdateCheck();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleSmartBackNavigation();
    }

    private void handleSmartBackNavigation() {
        if (webView == null) {
            finish();
            return;
        }
        String js = "(function(){"
                + "var modals=['clearModal','dialogModal','dexModal'];"
                + "for(var i=0;i<modals.length;i++){"
                + "  var m=document.getElementById(modals[i]);"
                + "  if(m && !m.classList.contains('hidden')){ m.classList.add('hidden'); return 'MODAL'; }"
                + "}"
                + "var gs=document.getElementById('gameScreen');"
                + "if(gs && !gs.classList.contains('hidden')){"
                + "  var back=document.getElementById('backToHomeBtn');"
                + "  if(back){ back.click(); return 'GAME'; }"
                + "}"
                + "return 'EXIT';"
                + "})()";

        webView.evaluateJavascript(js, value -> {
            if (value == null || value.contains("EXIT")) {
                finish();
            }
        });
    }

    private void initVersionState() {
        try {
            PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
            apkVersionName = pInfo.versionName != null ? pInfo.versionName : "1.0.0";
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                apkVersionCode = (int) pInfo.getLongVersionCode();
            } else {
                apkVersionCode = pInfo.versionCode;
            }
        } catch (Exception ignored) {
        }

        int bundledBuild = 1;
        String bundledVer = apkVersionName;
        try (InputStream is = getAssets().open("www/version.json")) {
            JSONObject bundledJson = new JSONObject(readStreamToString(is));
            bundledBuild = bundledJson.optInt("webBuild", 1);
            bundledVer = bundledJson.optString("version", apkVersionName);
        } catch (Exception ignored) {
        }

        File otaVerFile = new File(otaDir, "version.json");
        if (otaVerFile.isFile()) {
            try (InputStream is = new FileInputStream(otaVerFile)) {
                JSONObject otaJson = new JSONObject(readStreamToString(is));
                int savedOtaBuild = otaJson.optInt("webBuild", 0);
                String savedOtaVer = otaJson.optString("version", bundledVer);
                if (savedOtaBuild >= bundledBuild) {
                    activeWebBuild = savedOtaBuild;
                    activeVersion = savedOtaVer;
                    return;
                } else {
                    // 새로 설치한 APK가 더 최신이면 이전 OTA 캐시 정리
                    deleteRecursive(otaDir);
                }
            } catch (Exception e) {
                deleteRecursive(otaDir);
            }
        }

        activeWebBuild = bundledBuild;
        activeVersion = bundledVer;
    }

    private WebResourceResponse serveLocalOrOtaAsset(String rawPath) {
        String cleanPath = (rawPath == null || rawPath.isEmpty() || "/".equals(rawPath))
                ? "index.html"
                : rawPath.replaceFirst("^/+", "");

        if (cleanPath.contains("..")) {
            return null;
        }

        try {
            InputStream stream = null;
            File otaCandidate = new File(otaDir, cleanPath);
            if (otaCandidate.isFile() && otaCandidate.length() > 0) {
                stream = new FileInputStream(otaCandidate);
            } else {
                stream = getAssets().open("www/" + cleanPath);
            }

            String mime = guessMimeType(cleanPath);
            WebResourceResponse response = new WebResourceResponse(mime, "UTF-8", stream);
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store, no-cache, must-revalidate");
            headers.put("Access-Control-Allow-Origin", "*");
            response.setResponseHeaders(headers);
            return response;
        } catch (Exception e) {
            return null;
        }
    }

    private String guessMimeType(String path) {
        String lower = path.toLowerCase();
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js")) return "application/javascript";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".ico")) return "image/x-icon";
        return "application/octet-stream";
    }

    private void triggerOtaUpdateCheck() {
        if (!otaRunning.compareAndSet(false, true)) return;

        otaExecutor.execute(() -> {
            try {
                String winningBase = null;
                JSONObject bestRemote = null;
                int highestBuild = activeWebBuild;

                for (String base : REMOTE_BASES) {
                    try {
                        String verText = downloadString(base + "version.json?t=" + System.currentTimeMillis());
                        JSONObject json = new JSONObject(verText);
                        int remoteBuild = json.optInt("webBuild", 0);
                        if (remoteBuild > highestBuild) {
                            highestBuild = remoteBuild;
                            bestRemote = json;
                            winningBase = base;
                        }
                    } catch (Exception ignored) {
                    }
                }

                if (bestRemote == null || winningBase == null) {
                    return;
                }

                JSONArray filesArr = bestRemote.optJSONArray("files");
                if (filesArr == null || filesArr.length() == 0) {
                    filesArr = new JSONArray()
                            .put("index.html")
                            .put("style.css")
                            .put("sudoku.js")
                            .put("app.js")
                            .put("icon.svg")
                            .put("manifest.json")
                            .put("version.json");
                }

                File stagingDir = new File(getFilesDir(), "ota_staging");
                deleteRecursive(stagingDir);
                if (!stagingDir.mkdirs()) return;

                for (int i = 0; i < filesArr.length(); i++) {
                    String relFile = filesArr.getString(i);
                    if (relFile.contains("..")) continue;

                    File outFile = new File(stagingDir, relFile);
                    File parent = outFile.getParentFile();
                    if (parent != null && !parent.exists()) parent.mkdirs();

                    if ("version.json".equals(relFile)) {
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(bestRemote.toString(2).getBytes(StandardCharsets.UTF_8));
                        }
                    } else {
                        byte[] bytes = downloadBytes(winningBase + relFile + "?t=" + System.currentTimeMillis());
                        if (bytes.length == 0) {
                            deleteRecursive(stagingDir);
                            return;
                        }
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(bytes);
                        }
                    }
                }

                // 원자적(Atomic) 디렉터리 교체
                File backupDir = new File(getFilesDir(), "ota_backup");
                deleteRecursive(backupDir);
                if (otaDir.exists()) {
                    otaDir.renameTo(backupDir);
                }
                if (stagingDir.renameTo(otaDir)) {
                    deleteRecursive(backupDir);
                    activeWebBuild = bestRemote.optInt("webBuild", activeWebBuild);
                    activeVersion = bestRemote.optString("version", activeVersion);

                    final String payload = bestRemote.toString();
                    runOnUiThread(() -> {
                        if (webView != null) {
                            webView.evaluateJavascript(
                                    "window.onHamDokuOtaReady && window.onHamDokuOtaReady(" + JSONObject.quote(payload) + ");",
                                    null
                            );
                        }
                    });
                } else {
                    if (backupDir.exists() && !otaDir.exists()) {
                        backupDir.renameTo(otaDir);
                    }
                    deleteRecursive(stagingDir);
                }
            } catch (Exception ignored) {
            } finally {
                otaRunning.set(false);
            }
        });
    }

    private byte[] downloadBytes(String urlStr) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setConnectTimeout(7000);
        conn.setReadTimeout(10000);
        conn.setUseCaches(false);
        conn.setRequestProperty("Cache-Control", "no-cache");
        try {
            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                throw new RuntimeException("HTTP " + code);
            }
            try (InputStream is = conn.getInputStream();
                 ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) != -1) {
                    bos.write(buf, 0, n);
                }
                return bos.toByteArray();
            }
        } finally {
            conn.disconnect();
        }
    }

    private String downloadString(String urlStr) throws Exception {
        return new String(downloadBytes(urlStr), StandardCharsets.UTF_8);
    }

    private String readStreamToString(InputStream is) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = is.read(buf)) != -1) {
            bos.write(buf, 0, n);
        }
        return new String(bos.toByteArray(), StandardCharsets.UTF_8);
    }

    private void deleteRecursive(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) deleteRecursive(c);
            }
        }
        f.delete();
    }

    private void openBrowser(String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            startActivity(intent);
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        otaExecutor.shutdownNow();
    }

    public class HamDokuBridge {
        @JavascriptInterface
        public String getAppInfo() {
            try {
                JSONObject info = new JSONObject();
                info.put("apkVersionCode", apkVersionCode);
                info.put("apkVersionName", apkVersionName);
                info.put("otaWebBuild", activeWebBuild);
                info.put("otaVersion", activeVersion);
                return info.toString();
            } catch (Exception e) {
                return "{}";
            }
        }

        @JavascriptInterface
        public void triggerOtaCheck() {
            triggerOtaUpdateCheck();
        }

        @JavascriptInterface
        public void openExternalUrl(String url) {
            runOnUiThread(() -> openBrowser(url));
        }
    }
}
