import java.util.Properties

plugins {
  alias(libs.plugins.android.application)
}

// The single source of the version: android/version.properties.
// -PmadarVersionCode=N overrides it (only for testing the updater on an emulator).
val versionProps = Properties().apply {
  rootProject.file("version.properties").inputStream().use { load(it) }
}
val madarVersionCode = (findProperty("madarVersionCode") as String?)?.toInt()
  ?: versionProps.getProperty("versionCode").toInt()

// The release key lives OUTSIDE the repo (never on GitHub). Default folder:
// ~/Projects/Madar-signing (madar-release.jks + signing.properties), or $MADAR_SIGNING_DIR.
val signingDir = File(System.getenv("MADAR_SIGNING_DIR") ?: "${System.getProperty("user.home")}/Projects/Madar-signing")
val signingProps = File(signingDir, "signing.properties").takeIf { it.exists() }?.let { f ->
  Properties().apply { f.inputStream().use { load(it) } }
}

android {
  namespace = "app.madar"
  compileSdk = 36

  defaultConfig {
    applicationId = "app.madar"
    minSdk = 26
    targetSdk = 36
    versionCode = madarVersionCode
    versionName = versionProps.getProperty("versionName")
    buildConfigField("String", "SITE_URL", "\"https://mohammad100afghahi-ctrl.github.io/Planner/\"")
    buildConfigField("String", "RELEASES_API", "\"https://api.github.com/repos/mohammad100afghahi-ctrl/Planner/releases/latest\"")
  }

  signingConfigs {
    if (signingProps != null) {
      create("release") {
        storeFile = File(signingDir, signingProps.getProperty("storeFile"))
        storePassword = signingProps.getProperty("storePassword")
        keyAlias = signingProps.getProperty("keyAlias")
        keyPassword = signingProps.getProperty("keyPassword")
      }
    }
  }

  buildTypes {
    release {
      isMinifyEnabled = false
      signingConfig = signingConfigs.findByName("release")
    }
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }

  buildFeatures {
    buildConfig = true
  }
}

dependencies {
  implementation(libs.androidx.core.ktx)
  implementation(libs.androidbrowserhelper)
  implementation(libs.androidx.work.runtime.ktx)
  testImplementation(libs.junit)
}
