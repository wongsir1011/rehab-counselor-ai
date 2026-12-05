// RehabCounselor AI - Teaching Material Data Loader (M12 / D29: Teaching Material Is Data)
// Training Leads can extend cases, drills, theory content, and group-study material by editing
// the JSON data files under src/content/ without changing application code.

import casesData from "../content/cases.json" with { type: "json" };
import theoryData from "../content/theory.json" with { type: "json" };
import coLearningData from "../content/coLearning.json" with { type: "json" };
import metaData from "../content/meta.json" with { type: "json" };

export const MOCK_CASES = casesData;
export const MOCK_THEORY_DATA = theoryData;
export const MOCK_CO_LEARNING_CASES = coLearningData;
export const MOCK_ACHIEVEMENTS = metaData.achievements;
export const TRANSLATIONS = metaData.translations;
