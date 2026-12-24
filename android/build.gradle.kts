allprojects {
    repositories {
        google()
        mavenCentral()
        maven {
            url = uri("https://s3-ap-southeast-1.amazonaws.com/godel-release/godel/")
        }
    }
    configurations.all {
        resolutionStrategy {
            force("com.startapp:inapp-sdk:5.1.0")
        }
    }
}

/*
val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)
}
*/
// file_picker 8.3.7 pins itself to compileSdk 34, but the flutter_plugin_android_lifecycle
// it depends on requires anything consuming it to compile against API 36. Lift every
// Android subproject to 36 so the two agree. compileSdk only decides which APIs are
// available at compile time — minSdk and targetSdk are untouched.
//
// This has to be registered before the evaluationDependsOn block below, which forces the
// subprojects to evaluate immediately — after that it is too late to add an afterEvaluate.
subprojects {
    afterEvaluate {
        extensions.findByName("android")?.withGroovyBuilder {
            "compileSdkVersion"(36)
        }
    }
}

subprojects {
    project.evaluationDependsOn(":app")
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}
