package com.local.microsofttodo.app

import com.local.microsofttodo.app.data.TodoDatabase
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ModelsTest {

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        encodeDefaults = true
        explicitNulls = false
        prettyPrint = true
    }

    @Test
    fun syntheticRoundTrip() {
        val sample = """
            {
              "version": 1,
              "groups": [],
              "lists": [
                { "id": "l1", "displayName": "任务", "isDefault": true, "groupId": null,
                  "themeId": "blue", "showCompleted": true, "sortBy": "manual", "sortDir": "asc",
                  "order": 0, "createdDateTime": "2026-12-03T10:00:00Z" }
              ],
              "tasks": [
                { "id": "t1", "listId": "l1", "title": "测试任务", "status": "notStarted",
                  "importance": "high", "myDayDate": "2026-12-03", "dueDate": null,
                  "reminderDateTime": null, "recurrence": null, "categories": [],
                  "body": "备注", "bodyLastModifiedDateTime": null, "checklistItems": [],
                  "attachments": [], "order": 1, "createdDateTime": "2026-12-03T10:00:00Z",
                  "completedDateTime": null }
              ],
              "trash": [],
              "settings": { "darkMode": true, "apiKey": "" },
              "smartListPrefs": {
                "myDay": { "themeId": "blue", "showCompleted": true, "sortBy": "manual", "sortDir": "asc" },
                "important": { "themeId": "blue", "showCompleted": true, "sortBy": "manual", "sortDir": "asc" },
                "planned": { "themeId": "blue", "showCompleted": true, "sortBy": "manual", "sortDir": "asc" },
                "calendar": { "themeId": "blue", "showCompleted": true, "sortBy": "manual", "sortDir": "asc" },
                "all": { "themeId": "blue", "showCompleted": true, "sortBy": "manual", "sortDir": "asc" },
                "completed": { "themeId": "blue", "showCompleted": true, "sortBy": "manual", "sortDir": "asc" }
              },
              "lastUpdated": "2026-12-03T10:00:00Z"
            }
        """.trimIndent()

        val db = json.decodeFromString<TodoDatabase>(sample)
        assertEquals(1, db.lists.size)
        assertEquals(1, db.tasks.size)
        assertTrue(db.settings.darkMode)
        assertTrue(db.tasks[0].isImportant)
        assertEquals("2026-12-03", db.tasks[0].myDayDate)

        val out = json.encodeToString(TodoDatabase.serializer(), db)
        assertTrue(out.contains("\"title\": \"测试任务\"") || out.contains("\"title\":\"测试任务\""))

        val again = json.decodeFromString<TodoDatabase>(out)
        assertEquals(db.tasks.size, again.tasks.size)
        assertEquals(db.lists.size, again.lists.size)
    }

    @Test
    fun desktopDatabaseIfPresent() {
        val resource = javaClass.classLoader?.getResource("todo-db.json") ?: return
        val text = resource.readText()
        val db = json.decodeFromString<TodoDatabase>(text)
        println("desktop db: lists=${db.lists.size} tasks=${db.tasks.size} trash=${db.trash.size}")
        assertTrue(db.tasks.isNotEmpty())
        assertTrue(db.lists.isNotEmpty())

        val out = json.encodeToString(TodoDatabase.serializer(), db)
        val again = json.decodeFromString<TodoDatabase>(out)
        assertEquals(db.tasks.size, again.tasks.size)
        assertEquals(db.lists.size, again.lists.size)
        assertEquals(db.groups.size, again.groups.size)
    }
}
