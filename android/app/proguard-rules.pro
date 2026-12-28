# Keep Vosk and JNA JNI bridge classes
-keep class org.vosk.** { *; }
-keep class com.sun.jna.** { *; }
-keepclassmembers class * { native <methods>; }
