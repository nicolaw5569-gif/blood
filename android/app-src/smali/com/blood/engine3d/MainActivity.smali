# MainActivity приложения BLOOD 3D.
# Логика: открыть WebView на весь экран и загрузить локальную веб-версию
# движка из assets (apktool собирает этот smali в classes.dex).
# Java-эквивалент — в android/app-src/MainActivity.java (для читаемости;
# сборка идёт из smali, потому что в офлайн-конвейере нет Android SDK/javac).
.class public final Lcom/blood/engine3d/MainActivity;
.super Landroid/app/Activity;
.source "MainActivity.java"

.method protected onCreate(Landroid/os/Bundle;)V
    .registers 5

    invoke-super {p0, p1}, Landroid/app/Activity;->onCreate(Landroid/os/Bundle;)V

    new-instance v0, Landroid/webkit/WebView;
    invoke-direct {v0, p0}, Landroid/webkit/WebView;-><init>(Landroid/content/Context;)V

    invoke-virtual {v0}, Landroid/webkit/WebView;->getSettings()Landroid/webkit/WebViewSettings;
    move-result-object v1

    const/4 v2, 0x1
    invoke-virtual {v1, v2}, Landroid/webkit/WebViewSettings;->setJavaScriptEnabled(Z)V
    invoke-virtual {v1, v2}, Landroid/webkit/WebViewSettings;->setDomStorageEnabled(Z)V
    invoke-virtual {v1, v2}, Landroid/webkit/WebViewSettings;->setAllowFileAccess(Z)V

    const-string v1, "file:///android_asset/index.html"
    invoke-virtual {v0, v1}, Landroid/webkit/WebView;->loadUrl(Ljava/lang/String;)V

    invoke-virtual {p0, v0}, Landroid/app/Activity;->setContentView(Landroid/view/View;)V

    return-void
.end method
