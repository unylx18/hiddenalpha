package com.hiddenco.hiddenalpha;

import android.app.Activity;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.*;

public class MainActivity extends Activity {
    private WebView web;
    private FrameLayout root, splash;
    private VideoView video;
    private LinearLayout errorPanel;
    private TextView errorText;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean introDone = false;
    private boolean pageFailed = false;
    private Uri origin;
    private final int bg = Color.rgb(3, 18, 31);
    private final Runnable timeout = this::finishIntro;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        origin = Uri.parse(BuildConfig.SITE_URL);
        root = new FrameLayout(this); root.setBackgroundColor(bg);
        setContentView(root);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else { v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom()); }
            return insets;
        });
        web = new WebView(this); web.setBackgroundColor(bg);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSafeBrowsingEnabled(true);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        WebView.setWebContentsDebuggingEnabled(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (!r.isForMainFrame()) return false;
                Uri u = r.getUrl();
                if (sameOrigin(u)) return false;
                if ("https".equalsIgnoreCase(u.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                }
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) failPage("Unable to connect. Check your internet connection.");
            }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
                if (r.isForMainFrame() && e.getStatusCode() >= 400) failPage("Server response: " + e.getStatusCode());
            }
            @Override public void onReceivedSslError(WebView v, SslErrorHandler h, android.net.http.SslError e) { h.cancel(); failPage("Secure connection could not be verified."); }
        });
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        errorPanel = new LinearLayout(this); errorPanel.setOrientation(LinearLayout.VERTICAL); errorPanel.setGravity(Gravity.CENTER); errorPanel.setPadding(32,32,32,32); errorPanel.setBackgroundColor(bg);
        errorText = new TextView(this); errorText.setTextColor(Color.WHITE); errorText.setTextSize(16); errorText.setGravity(Gravity.CENTER); errorPanel.addView(errorText);
        Button retry = new Button(this); retry.setText("Retry"); retry.setOnClickListener(v -> { pageFailed = false; errorPanel.setVisibility(View.GONE); web.loadUrl(BuildConfig.SITE_URL); }); errorPanel.addView(retry);
        errorPanel.setVisibility(View.GONE); root.addView(errorPanel, new FrameLayout.LayoutParams(-1,-1));
        if (state != null) {
            introDone = true;
            if (web.restoreState(state) == null) web.loadUrl(BuildConfig.SITE_URL);
        } else { showIntro(); web.loadUrl(BuildConfig.SITE_URL); }
    }
    private boolean sameOrigin(Uri u) {
        return "https".equalsIgnoreCase(u.getScheme()) && origin.getHost() != null && origin.getHost().equalsIgnoreCase(u.getHost()) && port(u) == port(origin) && u.getUserInfo() == null;
    }
    private int port(Uri u) { return u.getPort() == -1 ? 443 : u.getPort(); }
    private void showIntro() {
        splash = new FrameLayout(this); splash.setBackgroundColor(bg);
        ImageView poster = new ImageView(this); poster.setImageResource(R.drawable.splash_poster); poster.setScaleType(ImageView.ScaleType.FIT_CENTER);
        splash.addView(poster, new FrameLayout.LayoutParams(-1,-1));
        video = new VideoView(this); video.setVisibility(View.INVISIBLE);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(-1,-1,Gravity.CENTER);
        splash.addView(video, lp); root.addView(splash, new FrameLayout.LayoutParams(-1,-1));
        video.setVideoURI(Uri.parse("android.resource://" + getPackageName() + "/" + R.raw.splash));
        video.setOnPreparedListener(p -> { p.setVolume(0,0); video.setVisibility(View.VISIBLE); video.start(); });
        video.setOnCompletionListener(p -> finishIntro());
        video.setOnErrorListener((p,w,e) -> { video.setVisibility(View.GONE); handler.postDelayed(timeout, 800); return true; });
        handler.postDelayed(timeout, 6500);
    }
    private void finishIntro() {
        if (introDone || isFinishing() || isDestroyed()) return;
        introDone = true; handler.removeCallbacks(timeout);
        if (video != null) video.stopPlayback();
        if (splash != null) { splash.animate().alpha(0f).setDuration(200).withEndAction(() -> root.removeView(splash)).start(); }
        if (pageFailed) errorPanel.setVisibility(View.VISIBLE);
    }
    private void failPage(String message) { pageFailed = true; errorText.setText(message); if (introDone) errorPanel.setVisibility(View.VISIBLE); }
    @Override public void onBackPressed() { if (!introDone) finishIntro(); else if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
    @Override protected void onSaveInstanceState(Bundle out) { web.saveState(out); super.onSaveInstanceState(out); }
    @Override protected void onPause() { super.onPause(); if (!introDone && video != null) video.pause(); if (web != null) web.onPause(); }
    @Override protected void onResume() { super.onResume(); if (!introDone && video != null) video.start(); if (web != null) web.onResume(); }
    @Override protected void onDestroy() { handler.removeCallbacksAndMessages(null); if (video != null) video.stopPlayback(); if (web != null) { root.removeView(web); web.destroy(); } super.onDestroy(); }
}
