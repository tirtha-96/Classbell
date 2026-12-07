package com.classbell.bd.data.samples

import com.classbell.bd.data.local.ClassEntryEntity
import com.classbell.bd.data.local.DayCode
import com.classbell.bd.data.local.EntryKind
import com.classbell.bd.data.local.RoutineEntity
import com.classbell.bd.data.local.RoutineType
import java.time.LocalDate
import java.util.UUID

object SampleRoutines {
    fun buildUniversityWeekly(): Pair<RoutineEntity, List<ClassEntryEntity>> {
        val routineId = "sample-uni-${UUID.randomUUID().toString().take(6)}"
        val routine = RoutineEntity(
            id = routineId,
            title = "CSE 3-1 Weekly Routine (BUET/DU Style)",
            type = RoutineType.WEEKLY,
            createdAt = System.currentTimeMillis(),
            selectedSectionsCsv = "Sec A",
            isActive = true
        )
        val entries = listOf(
            ClassEntryEntity(
                id = "$routineId-1",
                routineId = routineId,
                kind = EntryKind.CLASS,
                subjectName = "Data Structures & Algorithms",
                subjectCode = "CSE 203",
                teacher = "Dr. Mahmudul Hasan",
                room = "Room 304",
                building = "ECE Building",
                section = "Sec A",
                dayOfWeek = DayCode.SUN,
                startMinutes = 8 * 60 + 30,
                endMinutes = 9 * 60 + 50,
                colorSeed = 1,
                sourceText = "CSE 203 | MH | Room 304"
            ),
            ClassEntryEntity(
                id = "$routineId-2",
                routineId = routineId,
                kind = EntryKind.LAB,
                subjectName = "Algorithms Sessional Lab",
                subjectCode = "CSE 204",
                teacher = "T. Rahman",
                room = "Lab 402",
                building = "ECE Building",
                section = "Sec A",
                dayOfWeek = DayCode.SUN,
                startMinutes = 10 * 60 + 30,
                endMinutes = 13 * 60,
                colorSeed = 2,
                sourceText = "CSE 204 Lab | TR | Lab 402"
            ),
            ClassEntryEntity(
                id = "$routineId-3",
                routineId = routineId,
                kind = EntryKind.CLASS,
                subjectName = "Discrete Mathematics",
                subjectCode = "CSE 205",
                teacher = "Prof. Farhana Yasmin",
                room = "Room 212",
                building = "Academic 2",
                section = "Sec A",
                dayOfWeek = DayCode.MON,
                startMinutes = 9 * 60,
                endMinutes = 10 * 60 + 20,
                colorSeed = 3,
                sourceText = "CSE 205 | FY | 212"
            ),
            ClassEntryEntity(
                id = "$routineId-4",
                routineId = routineId,
                kind = EntryKind.CLASS,
                subjectName = "Digital Logic Design",
                subjectCode = "EEE 263",
                teacher = "S. K. Das",
                room = "Room 501",
                building = "Old Academic",
                section = "Sec A",
                dayOfWeek = DayCode.TUE,
                startMinutes = 11 * 60,
                endMinutes = 12 * 60 + 20,
                colorSeed = 4,
                sourceText = "EEE 263 | SKD | R-501"
            ),
            ClassEntryEntity(
                id = "$routineId-5",
                routineId = routineId,
                kind = EntryKind.CLASS,
                subjectName = "Linear Algebra",
                subjectCode = "MATH 241",
                teacher = "A. Karim",
                room = "Room 108",
                building = "Science Annex",
                section = "Sec A",
                dayOfWeek = DayCode.WED,
                startMinutes = 14 * 60,
                endMinutes = 15 * 60 + 20,
                colorSeed = 5,
                sourceText = "MATH 241 | AK | 108"
            ),
            ClassEntryEntity(
                id = "$routineId-6",
                routineId = routineId,
                kind = EntryKind.CLASS,
                subjectName = "Bangladesh Studies",
                subjectCode = "HUM 103",
                teacher = "N. Sultana",
                room = "Room 204",
                building = "Arts Bhaban",
                section = "Sec A",
                dayOfWeek = DayCode.THU,
                startMinutes = 9 * 60 + 30,
                endMinutes = 10 * 60 + 50,
                colorSeed = 6,
                sourceText = "HUM 103 | NS | 204"
            )
        )
        return routine to entries
    }

    fun buildBanglaSchoolRoutine(): Pair<RoutineEntity, List<ClassEntryEntity>> {
        val routineId = "sample-school-${UUID.randomUUID().toString().take(6)}"
        val routine = RoutineEntity(
            id = routineId,
            title = "দশম শ্রেণি (প্রভাতি শাখা) রুটিন",
            type = RoutineType.WEEKLY,
            createdAt = System.currentTimeMillis(),
            selectedSectionsCsv = "ক শাখা",
            isActive = true
        )
        val entries = listOf(
            ClassEntryEntity(
                id = "$routineId-1",
                routineId = routineId,
                subjectName = "বাংলা প্রথম পত্র",
                teacher = "রফিকুল ইসলাম",
                room = "কক্ষ ১০২",
                building = "মূল ভবন",
                section = "ক শাখা",
                dayOfWeek = DayCode.SUN,
                startMinutes = 7 * 60 + 45,
                endMinutes = 8 * 60 + 30,
                colorSeed = 2,
                sourceText = "১ম ঘণ্টা: বাংলা ১ম (কক্ষ ১০২)"
            ),
            ClassEntryEntity(
                id = "$routineId-2",
                routineId = routineId,
                subjectName = "সাধারণ গণিত",
                teacher = "নাজমুল হক",
                room = "কক্ষ ১০২",
                building = "মূল ভবন",
                section = "ক শাখা",
                dayOfWeek = DayCode.SUN,
                startMinutes = 8 * 60 + 30,
                endMinutes = 9 * 60 + 15,
                colorSeed = 1,
                sourceText = "২য় ঘণ্টা: গণিত (কক্ষ ১০২)"
            ),
            ClassEntryEntity(
                id = "$routineId-3",
                routineId = routineId,
                subjectName = "পদার্থবিজ্ঞান",
                teacher = "সাবরিনা আক্তার",
                room = "বিজ্ঞান কক্ষ ২০৪",
                building = "বিজ্ঞান ভবন",
                section = "ক শাখা",
                dayOfWeek = DayCode.MON,
                startMinutes = 9 * 60 + 15,
                endMinutes = 10 * 60,
                colorSeed = 4,
                sourceText = "৩য় ঘণ্টা: পদার্থবিজ্ঞান (২০৪)"
            ),
            ClassEntryEntity(
                id = "$routineId-4",
                routineId = routineId,
                subjectName = "ইংরেজি দ্বিতীয় পত্র",
                teacher = "তানভীর আহমেদ",
                room = "কক্ষ ১০২",
                building = "মূল ভবন",
                section = "ক শাখা",
                dayOfWeek = DayCode.TUE,
                startMinutes = 10 * 60 + 20,
                endMinutes = 11 * 60 + 5,
                colorSeed = 3,
                sourceText = "৪র্থ ঘণ্টা: ইংরেজি ২য়"
            )
        )
        return routine to entries
    }

    fun buildExamSchedule(): Pair<RoutineEntity, List<ClassEntryEntity>> {
        val routineId = "sample-exam-${UUID.randomUUID().toString().take(6)}"
        val today = LocalDate.now()
        val routine = RoutineEntity(
            id = routineId,
            title = "Mid-Semester Exam Schedule",
            type = RoutineType.EXAM,
            createdAt = System.currentTimeMillis(),
            selectedSectionsCsv = "All",
            isActive = true
        )
        val entries = listOf(
            ClassEntryEntity(
                id = "$routineId-1",
                routineId = routineId,
                kind = EntryKind.EXAM,
                subjectName = "Operating Systems",
                subjectCode = "CSE 313",
                room = "Exam Hall B (Seat 14)",
                building = "Central Auditorium",
                section = "All",
                dateIso = today.plusDays(2).toString(),
                startMinutes = 10 * 60,
                endMinutes = 12 * 60,
                colorSeed = 5,
                sourceText = "CSE 313 | 10:00-12:00 | Hall B"
            ),
            ClassEntryEntity(
                id = "$routineId-2",
                routineId = routineId,
                kind = EntryKind.EXAM,
                subjectName = "Computer Networks",
                subjectCode = "CSE 321",
                room = "Room 405 (Seat 08)",
                building = "Academic 2",
                section = "All",
                dateIso = today.plusDays(5).toString(),
                startMinutes = 14 * 60,
                endMinutes = 16 * 60,
                colorSeed = 6,
                sourceText = "CSE 321 | 2:00-4:00 PM | R-405"
            )
        )
        return routine to entries
    }
}
