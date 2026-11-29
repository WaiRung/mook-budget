export interface BudgetPeriod {
  column: number;
  name: string;
  detail: string;
  amount: number;
}

export interface BudgetItem {
  id: string;
  rowNumber: number;
  name: string;
  detail: string;
  amount: number;
  total: number;
  percentage: number | null;
  periods: BudgetPeriod[];
}

export interface BudgetSummary {
  name: string;
  amount: number;
  total: number;
  percentage: number | null;
  periods: number[];
}

export interface BudgetTable {
  id: string;
  number: number;
  title: string;
  firstRow: number;
  items: BudgetItem[];
  summary: BudgetSummary;
}

export interface BudgetSheet {
  name: string;
  tables: BudgetTable[];
  projectSummary: BudgetSummary | null;
}

export type FundingSource = 'actual' | 'loan';

export interface BudgetLoanAllocation {
  tableId: string;
  itemIds: string[];
  amount: number;
}

export interface BudgetLoan {
  id: string;
  allocations: BudgetLoanAllocation[];
  amount: number;
  note: string;
  createdAt: string;
  // Backward compatibility for loans created by earlier app versions.
  tableId?: string;
  itemIds?: string[];
}

export interface ExpenseTransaction {
  id: string;
  itemId: string;
  amount: number;
  details: string[];
  fundingSource: FundingSource;
  loanId?: string;
  loanTableId?: string;
  createdAt: string;
}
