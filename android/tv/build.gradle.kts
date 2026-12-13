import java.util.Properties

plugins {
  alias(libs.plugins.android.application)
}

// The single source of the version: android/tv/version.properties.
// -PmadarTvVersionCode=N overrides it (only for testing the updater on an emulator).
val versionProps = Properties().apply {
  project.file("version.properties").inputStream().use { load(it) }
}
val tvVersionCode = (findProperty("madarTvVersionCode") as String?)?.toInt()
  ?: versionProps.getProperty("versionCode").toInt()

// Same release key as the phone app, OUTSIDE the repo (never on GitHub):
// ~/Projects/Madar-signing (madar-release.jks + signing.properties), or $MADAR_SIGNING_DIR.
val signingDir = File(System.getenv("MADAR_SIGNING_DIR") ?: "${System.getProperty("user.home")}/Projects/Madar-signing")
val signingProps = File(signingDir, "signing.properties").takeIf { it.exists() }?.let { f ->
  Properties().apply { f.inputStream().use { load(it) } }
}

android {
  namespace = "app.madar.tv"
  compileSdk = 36

  defaultConfig {
    applicationId = "app.madar.tv"
    minSdk = 26
    targetSdk = 36
    versionCode = tvVersionCode
    versionName = versionProps.getProperty("versionName")
    // -PmadarTvSiteUrl=http://10.0.2.2:8771/app?app=tv points a debug build at the local harness (tests/ui-harness)
    val siteUrl = (findProperty("madarTvSiteUrl") as String?) ?: "https://mohammad100afghahi-ctrl.github.io/Planner/"
    buildConfigField("String", "SITE_URL", "\"$siteUrl\"")
    manifestPlaceholders["cleartext"] = "false"
    buildConfigField("String", "RELEASES_API", "\"https://api.github.com/repos/mohammad100afghahi-ctrl/Planner/releases?per_page=30\"")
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
    debug {
      manifestPlaceholders["cleartext"] = "true" // the harness is plain http
    }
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
  implementation(libs.androidx.webkit)
  testImplementation(libs.junit)
}
