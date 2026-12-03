package com.local.microsofttodo.app.util

import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit

object Dates {

    val zone: ZoneId = ZoneId.systemDefault()

    private val weekdayNames = listOf("周一", "周二", "周三", "周四", "周五", "周六", "周日")

    fun nowIso(): String = OffsetDateTime.now().withNano(0).toString()

    fun today(): String = LocalDate.now().toString()

    fun parseDate(value: String?): LocalDate? {
        if (value.isNullOrBlank()) return null
        return try {
            LocalDate.parse(value.take(10))
        } catch (_: Exception) {
            null
        }
    }

    fun parseDateTime(value: String?): LocalDateTime? {
        if (value.isNullOrBlank()) return null
        return try {
            LocalDateTime.parse(value.replace(' ', 'T'))
        } catch (_: Exception) {
            null
        }
    }

    /** Short human label: 今天 / 明天 / 昨天 / 周三 / 12月3日 */
    fun dueLabel(value: String?): String? {
        val d = parseDate(value) ?: return null
        val today = LocalDate.now()
        val days = ChronoUnit.DAYS.between(today, d)
        return when {
            days == 0L -> "今天"
            days == 1L -> "明天"
            days == -1L -> "昨天"
            days in 2L..6L -> weekdayNames[d.dayOfWeek.value - 1]
            else -> "${d.monthValue}月${d.dayOfMonth}日"
        }
    }

    fun isOverdue(value: String?): Boolean {
        val d = parseDate(value) ?: return false
        return d.isBefore(LocalDate.now())
    }

    fun isToday(value: String?): Boolean {
        val d = parseDate(value) ?: return false
        return d == LocalDate.now()
    }

    fun dateTimeLabel(value: String?): String? {
        val dt = parseDateTime(value) ?: return null
        val today = LocalDate.now()
        val day = dt.toLocalDate()
        val days = ChronoUnit.DAYS.between(today, day)
        val time = "%02d:%02d".format(dt.hour, dt.minute)
        return when (days) {
            0L -> "今天 $time"
            1L -> "明天 $time"
            -1L -> "昨天 $time"
            else -> "${day.monthValue}月${day.dayOfMonth}日 $time"
        }
    }
}
