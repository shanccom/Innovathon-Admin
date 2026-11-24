import {
  type DeliverablesWarning,
  type TeamDeliverablesReport,
  type TeamDeliverablesSummary,
} from '../../domain/models/deliverable.model';
import { DeliverablesRepository } from '../../domain/repositories/deliverables.repository';
import { buildTeamDeliverablesReport, summarizeReport } from '../../domain/services/deliverables-report.service';
import { appsScriptDeliverablesRepository } from '../../infrastructure/repositories/apps-script-deliverables.repository';

export interface DeliverablesReportResult {
  report: TeamDeliverablesReport;
  summary: TeamDeliverablesSummary;
  generatedAt: string;
  warnings: DeliverablesWarning[];
}

export class GetDeliverablesReportUseCase {
  constructor(private readonly repository: DeliverablesRepository = appsScriptDeliverablesRepository) {}

  async execute(idToken: string): Promise<DeliverablesReportResult> {
    const snapshot = await this.repository.getDeliverablesStatus(idToken);
    const report = buildTeamDeliverablesReport(snapshot.teams, snapshot.submissionsByDeliverable);
    return {
      report,
      summary: summarizeReport(report),
      generatedAt: snapshot.generatedAt,
      warnings: snapshot.warnings,
    };
  }
}

export const getDeliverablesReportUseCase = new GetDeliverablesReportUseCase();
