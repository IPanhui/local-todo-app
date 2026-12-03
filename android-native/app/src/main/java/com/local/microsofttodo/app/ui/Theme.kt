package com.local.microsofttodo.app.ui

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

val TodoBlue = Color(0xFF2564CF)
val TodoBlueLight = Color(0xFF78A5F2)
val TodoRed = Color(0xFFD13438)

private val LightColors = lightColorScheme(
    primary = TodoBlue,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFEFF6FC),
    onPrimaryContainer = TodoBlue,
    secondary = Color(0xFF605E5C),
    background = Color(0xFFFAF9F8),
    onBackground = Color(0xFF323130),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF323130),
    surfaceVariant = Color(0xFFF3F2F1),
    onSurfaceVariant = Color(0xFF605E5C),
    outline = Color(0xFFE1DFDD),
    outlineVariant = Color(0xFFEDEBE9),
    error = TodoRed,
)

private val DarkColors = darkColorScheme(
    primary = TodoBlueLight,
    onPrimary = Color(0xFF0A1F44),
    primaryContainer = Color(0xFF1B3A6B),
    onPrimaryContainer = Color(0xFFD6E4FF),
    secondary = Color(0xFFA19F9D),
    background = Color(0xFF1B1A19),
    onBackground = Color(0xFFF3F2F1),
    surface = Color(0xFF252423),
    onSurface = Color(0xFFF3F2F1),
    surfaceVariant = Color(0xFF292827),
    onSurfaceVariant = Color(0xFFA19F9D),
    outline = Color(0xFF3B3A39),
    outlineVariant = Color(0xFF323130),
    error = Color(0xFFF1707B),
)

@Composable
fun TodoTheme(darkTheme: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    val colors = if (darkTheme) DarkColors else LightColors
    val view = LocalView.current
    SideEffect {
        val window = view.context.findActivity()?.window ?: return@SideEffect
        window.statusBarColor = colors.surface.toArgb()
        window.navigationBarColor = colors.surface.toArgb()
        WindowCompat.getInsetsController(window, view).apply {
            isAppearanceLightStatusBars = !darkTheme
            isAppearanceLightNavigationBars = !darkTheme
        }
    }
    MaterialTheme(colorScheme = colors, content = content)
}

private fun Context.findActivity(): Activity? {
    var ctx: Context? = this
    while (ctx is ContextWrapper) {
        if (ctx is Activity) return ctx
        ctx = ctx.baseContext
    }
    return null
}
