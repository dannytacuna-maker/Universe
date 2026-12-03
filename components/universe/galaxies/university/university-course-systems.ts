import type { CourseSystemDefinition } from "./course-system-definition";

export const universityCourseSystems = [
  {
    displayName: "Logistics & Distribution",
    id: "logistics",
    name: "Logistics and Distribution",
    palette: {
      core: "#f3fbff",
      halo: "#78c8ff",
      orbit: "#79aeea",
    },
    schedule: [
      {
        day: "monday",
        endTime: "18:30",
        group: "M41",
        room: "E133",
        startTime: "16:30",
      },
      {
        day: "thursday",
        endTime: "18:30",
        group: "M41",
        room: "E133",
        startTime: "16:30",
      },
    ],
    sourceName: "Distribución Logística",
    status: "active",
  },
  {
    displayName: "Business Ethics",
    id: "business-ethics",
    name: "International Business Ethics",
    palette: {
      core: "#edf6ff",
      halo: "#9895d8",
      orbit: "#7778aa",
    },
    schedule: [
      {
        day: "monday",
        endTime: "20:30",
        group: "M41",
        room: "E123",
        startTime: "18:30",
      },
      {
        day: "tuesday",
        endTime: "20:30",
        group: "M41",
        room: "E125",
        startTime: "18:30",
      },
    ],
    sourceName: "Ética en los Negocios Internacionales",
    status: "active",
  },
  {
    displayName: "Idioma C II",
    id: "language-a-iii",
    name: "Idioma C II",
    palette: {
      core: "#eefeff",
      halo: "#64bac8",
      orbit: "#548a96",
    },
    schedule: [
      {
        day: "monday",
        endTime: "12:30",
        group: "M33",
        room: "A372",
        startTime: "10:30",
      },
      {
        day: "tuesday",
        endTime: "16:30",
        group: "M33",
        room: "A351",
        startTime: "14:30",
      },
    ],
    sourceName: "Idioma CII",
    status: "active",
  },
  {
    displayName: "Human Resources",
    id: "human-resources-management",
    name: "Human Resources Management",
    palette: {
      core: "#f5f6ff",
      halo: "#8d9ec3",
      orbit: "#6c7892",
    },
    schedule: [
      {
        day: "thursday",
        endTime: "16:30",
        group: "M32",
        room: "E128",
        startTime: "14:30",
      },
      {
        day: "friday",
        endTime: "14:30",
        group: "M32",
        room: "C223",
        startTime: "12:30",
      },
    ],
    sourceName: "Gestión de Recursos Humanos",
    status: "active",
  },
  {
    displayName: "Mergers & Acquisitions",
    id: "mergers-acquisitions",
    name: "Mergers and Acquisitions",
    palette: {
      core: "#fff6ef",
      halo: "#e09a6c",
      orbit: "#b87558",
    },
    schedule: [
      {
        day: "tuesday",
        endTime: "18:30",
        group: "M41",
        room: "E135",
        startTime: "16:30",
      },
      {
        day: "thursday",
        endTime: "20:30",
        group: "M41",
        room: "E114",
        startTime: "18:30",
      },
    ],
    sourceName: "Fusiones y Adquisiciones",
    status: "active",
  },
  {
    displayName: "Emerging Powers & Markets",
    id: "emerging-markets",
    name: "Emerging Powers and Markets",
    palette: {
      core: "#f0fff6",
      halo: "#6dcaa0",
      orbit: "#4e9a78",
    },
    schedule: [
      {
        day: "wednesday",
        endTime: "16:30",
        group: "M41",
        room: "E132",
        startTime: "14:30",
      },
      {
        day: "friday",
        endTime: "18:30",
        group: "M41",
        room: "E121",
        startTime: "16:30",
      },
    ],
    sourceName: "Potencias y Mercados Emergentes",
    status: "active",
  },
  {
    displayName: "International Finance",
    id: "international-finance",
    name: "International Finance",
    palette: {
      core: "#effaf5",
      halo: "#5ecf9a",
      orbit: "#3f9a72",
    },
    schedule: [],
    sourceName: "Finanzas Internacionales",
    status: "future",
  },
  {
    displayName: "Innovation Management",
    id: "innovation-management",
    name: "Innovation Management",
    palette: {
      core: "#fff4fb",
      halo: "#e38bc4",
      orbit: "#b45f97",
    },
    schedule: [],
    sourceName: "Gestión de la Innovación",
    status: "future",
  },
  {
    displayName: "Project Management",
    id: "project-management",
    name: "Project Management",
    palette: {
      core: "#f5f8ff",
      halo: "#8aa4e8",
      orbit: "#6278b5",
    },
    schedule: [],
    sourceName: "Gestión de Proyectos",
    status: "future",
  },
  {
    displayName: "Intl. Negotiation & Diplomacy",
    id: "international-negotiation",
    name: "International Negotiation and Diplomacy",
    palette: {
      core: "#fff8ef",
      halo: "#e0b36a",
      orbit: "#b38745",
    },
    schedule: [],
    sourceName: "Negociación Internacional y Diplomacia",
    status: "future",
  },
  {
    displayName: "External Internship I",
    id: "external-internship-i",
    name: "External Internship I",
    palette: {
      core: "#f2fbff",
      halo: "#6ec0e0",
      orbit: "#4a8fa8",
    },
    schedule: [],
    sourceName: "Prácticas Externas I",
    status: "future",
  },
  {
    displayName: "External Internship II",
    id: "external-internship-ii",
    name: "External Internship II",
    palette: {
      core: "#f2fbff",
      halo: "#6ec0e0",
      orbit: "#4a8fa8",
    },
    schedule: [],
    sourceName: "Prácticas Externas II",
    status: "future",
  },
  {
    displayName: "Final Project",
    id: "final-project",
    name: "Final Degree Project",
    palette: {
      core: "#fff9ea",
      halo: "#d6b56f",
      orbit: "#9f8351",
    },
    schedule: [],
    sourceName: "Trabajo Fin de Grado Negocios Internacionales",
    status: "future",
  },
] as const satisfies readonly CourseSystemDefinition[];

/** Courses that appear on the Home calendar timetable — current semester only. */
export const currentUniversityCourseSystems = universityCourseSystems.filter(
  (course) => course.status === "active" && course.schedule.length > 0,
);

export const logisticsCourseSystem = universityCourseSystems[0];
