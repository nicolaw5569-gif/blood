// Читаемая Java-версия активности (смысл 1-в-1 повторяет smali рядом в smali/).
// Нужна, чтобы проект можно было собрать и обычным Android SDK/Gradle:
// тогда этот файл кладётся в src/main/java/com/blood/engine3d/, а smali не используется.
package com.blood.engine3d;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebView;

public final class MainActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WebView webView = new WebView(this);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(true);
        webView.loadUrl("file:///android_asset/index.html");
        setContentView(webView);
    }
}
