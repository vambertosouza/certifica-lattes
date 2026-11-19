import type { Rule, RuleSet } from './types';
import { PARAMS } from './fields';
import base from './rules/regras-v2.0.0.json';

/** Base oficial de regras desta versão do app. Cada análise grava `versao`. */
export const DEFAULT_RULESET: RuleSet = base as RuleSet;
export const RULES_VERSION = DEFAULT_RULESET.versao;

export const ruleById = (rules: Rule[], id: string | null | undefined): Rule | null =>
  (id && rules.find(r => r.id === id)) || null;

/** Parâmetros (nivel_formacao, natureza...) usados nos campos de uma regra. */
export function ruleParams(r: Rule): string[] {
  const keys = r.campos.flatMap(c => [...c.valor.matchAll(/\{(\w+)\}/g)].map(m => m[1]));
  return [...new Set(keys.filter(k => PARAMS[k]))];
}

/** Rótulo de versão mostrado ao usuário e gravado nas análises. */
export const rulesetLabel = (rs: RuleSet): string => rs.versao + (rs.personalizada ? '+personalizada' : '');
