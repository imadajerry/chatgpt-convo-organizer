import type { OrganizerSettings } from "./types";

export const DEFAULT_RULES = {
  "Java Development": [
    "java",
    "jsp",
    "servlet",
    "spring",
    "hibernate",
    "jdbc",
    "maven",
    "oop"
  ],
  "Machine Learning": [
    "machine learning",
    "ml",
    "tensorflow",
    "scikit-learn",
    "neural network",
    "classification",
    "regression",
    "dataset"
  ],
  "Data Science": [
    "pandas",
    "numpy",
    "matplotlib",
    "data analysis",
    "visualization",
    "statistics",
    "jupyter",
    "python"
  ],
  "Web Development": [
    "html",
    "css",
    "javascript",
    "react",
    "node",
    "frontend",
    "backend",
    "api"
  ],
  "Mobile Development": [
    "android",
    "kotlin",
    "swift",
    "flutter",
    "react native",
    "ios",
    "mobile app",
    "apk"
  ],
  "DevOps": [
    "docker",
    "kubernetes",
    "ci/cd",
    "jenkins",
    "terraform",
    "aws",
    "deployment",
    "linux"
  ],
  "Cybersecurity": [
    "security",
    "penetration testing",
    "xss",
    "sql injection",
    "encryption",
    "firewall",
    "malware",
    "authentication"
  ],
  "Cloud Computing": [
    "aws",
    "azure",
    "gcp",
    "cloud",
    "serverless",
    "lambda",
    "virtual machine",
    "storage"
  ],
  "Database Management": [
    "mysql",
    "postgresql",
    "mongodb",
    "sql",
    "database",
    "query",
    "normalization",
    "indexing"
  ],
  "Power BI": [
    "power bi",
    "dax",
    "dashboard",
    "visualization",
    "report",
    "power query",
    "m language",
    "analytics"
  ],
  "Research Methodology": [
    "research",
    "hypothesis",
    "literature review",
    "sampling",
    "questionnaire",
    "thesis",
    "citation",
    "methodology"
  ],
  "Software Testing": [
    "testing",
    "stqa",
    "unit test",
    "integration test",
    "selenium",
    "bug",
    "qa",
    "test case"
  ],
  "Optimization Techniques": [
    "linear programming",
    "simplex",
    "transportation problem",
    "modi",
    "optimization",
    "nwcm",
    "vam",
    "lcm"
  ],
  "Creative Writing": [
    "poem",
    "story",
    "novel",
    "lyrics",
    "screenplay",
    "character",
    "dialogue",
    "fiction"
  ],
  "Exam Preparation": [
    "notes",
    "important questions",
    "mcq",
    "revision",
    "exam",
    "syllabus",
    "assignment",
    "viva"
  ]
}

export const DEFAULT_SETTINGS: OrganizerSettings = {
  enabled: true,
  dryRun: true,
  debug: false,
  titleOnlyClassification: false,
  autoScrollSidebar: false,
  autoCreateProjects: true,
  useDirectMove: true,
  autoMoveThreshold: 0.85,
  approvalThreshold: 0.55,
  minMessages: 2,
  inactivityDebounceMs: 6000,
  rules: DEFAULT_RULES,
  projectAliases: {},
  ignoredConversationIds: [],
  userKeywordBoosts: {}
};

export const STORAGE_KEYS = {
  settings: "organizer.settings",
  decisions: "organizer.decisions",
  lastReviewSession: "organizer.lastReviewSession",
  projectCatalog: "organizer.projectCatalog",
  batchUiPosition: "organizer.batchUiPosition",
  logs: "organizer.logs"
} as const;
