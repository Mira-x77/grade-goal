# Project-specific R8 / ProGuard rules.
#
# The web app lives in assets/public and is untouched by R8. These rules only
# protect the native Capacitor bridge and plugin code, which is reached via
# reflection from the WebView.

# Keep line numbers so Play Console crash reports stay readable.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Capacitor reads annotations at runtime when registering plugins.
-keepattributes *Annotation*

# Capacitor ships consumer rules for @CapacitorPlugin / Plugin subclasses and
# plugin callbacks. Keep the WebView <-> native bridge entry points as well.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep the Capacitor runtime and bridge; plugin discovery and the JS bridge
# resolve classes and methods by name at runtime.
-keep class com.getcapacitor.** { *; }
-dontwarn com.getcapacitor.**
