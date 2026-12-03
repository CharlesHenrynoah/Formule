/**
 * Responsabilités standardisées. Elles ne décrivent pas un métier fermé :
 * la mission décide lesquelles sont actives, et les méthodes restent générées.
 * Une seule conversation porte toute l'équipe. On n'ouvre pas un modèle par rôle.
 */

export interface Duty {
  id: 'intent' | 'material' | 'model' | 'compute' | 'forecast' | 'interface' | 'governance' | 'contradiction';
  /** Nom de la responsabilité. Ce n'est pas une règle de secteur. */
  label: string;
  /** Termes mesurables sur l'état observé. Jamais des mots du prompt. */
  terms: string[];
}

export interface MissionShape {
  objectives: number;
  collections: number;
  relations: number;
  hasSimulation: boolean;
  hasPeriod: boolean;
  hasUnits: boolean;
}

const INTENT: Duty = { id: 'intent', label: 'Business Analyst', terms: ['unsatisfied'] };
const MATERIAL: Duty = { id: 'material', label: 'Data Engineer', terms: ['unexploitable', 'unacquired', 'failed'] };
const MODEL: Duty = { id: 'model', label: 'Data Architect', terms: ['unexploitable'] };
const COMPUTE: Duty = { id: 'compute', label: 'Data Analyst', terms: ['unsatisfied', 'failed'] };
const FORECAST: Duty = { id: 'forecast', label: 'Data Scientist', terms: ['unsatisfied'] };
const INTERFACE: Duty = { id: 'interface', label: 'BI Developer', terms: ['unsatisfied', 'cost'] };
const GOVERNANCE: Duty = { id: 'governance', label: 'Data Steward', terms: ['failed', 'unexploitable'] };
const CONTRADICTION: Duty = { id: 'contradiction', label: 'QA Analyst', terms: ['unsatisfied', 'failed'] };

/** Trois responsabilités suffisent souvent. Les autres n'apparaissent que si la forme l'exige. */
export function dutiesFor(shape: MissionShape): Duty[] {
  const duties: Duty[] = [INTENT, MATERIAL, CONTRADICTION];
  if (shape.objectives > 0) duties.push(COMPUTE);
  if (shape.collections > 1 || shape.relations > 0) duties.push(MODEL);
  if (shape.hasSimulation) duties.push(FORECAST);
  if (shape.hasPeriod || shape.hasUnits) duties.push(GOVERNANCE);
  if (shape.collections > 0) duties.push(INTERFACE);
  return duties;
}

/** Un seul contexte de modèle, quelles que soient les responsabilités actives. */
export function assignment(duties: Duty[]): { contexts: 1; duties: string[] } {
  return { contexts: 1, duties: duties.map((d) => d.id) };
}

export interface ComputeCollection {
  queryId: string;
  rows: unknown[];
  fields: string[];
}

/**
 * Plusieurs collections restent distinctes.
 * Une seule collection continue d'être passée comme tableau, pour les fonctions déjà générées.
 */
export function computePayload(collections: ComputeCollection[], source: string): unknown {
  const first = collections[0]?.rows ?? [];
  if (collections.length > 1 || /\bcollections\b/.test(source)) return { collections, rows: first };
  return first;
}

export interface LocalVariable {
  id: string;
  min: number;
  max: number;
  step: number;
  default: number;
}

/** Décision et potentiel local, mesurés sur les lignes observées. Aucun optimum de métier. */
export function localPrograms(variables: LocalVariable[]): { decide: string; assess: string } {
  const spec = JSON.stringify(variables.slice(0, 8).map((v) => ({
    id: v.id, min: v.min, max: v.max, step: v.step > 0 ? v.step : 1, default: v.default,
  })));
  const decide = variables.length
    ? `function decide(input){ const base=Object.assign({}, input.variables||{}); const spec=${spec}; const options=[{note:"tenir",variables:Object.assign({},base)}]; for (const v of spec){ const cur=Number(base[v.id]??v.default); const up=Math.min(v.max, cur+v.step); const down=Math.max(v.min, cur-v.step); if(up!==cur) options.push({note:"monter "+v.id,variables:Object.assign({},base,{[v.id]:up})}); if(down!==cur) options.push({note:"baisser "+v.id,variables:Object.assign({},base,{[v.id]:down})}); } return {options:options.slice(0,6)}; }`
    : 'function decide(input){ const n=Array.isArray(input.rows)?input.rows.length:0; if(!n) return {deliberative:true}; return {note:n+" lignes",variables:input.variables||{}}; }';
  const assess = 'function assess(input){ const rows=Array.isArray(input.rows)?input.rows.length:0; const total=Number(input.total||rows); if(!total) return 1; return Math.max(0, 1-rows/total); }';
  return { decide, assess };
}
