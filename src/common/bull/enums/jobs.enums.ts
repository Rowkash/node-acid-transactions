// export enum JobsEnum {
//   TRANSFER_JOB = 'transfer-job',
// }

export const OutboxEventsJobs = {
  MoneyTransferred: 'MoneyTransferred',
} as const;

export const Jobs = {
  ...OutboxEventsJobs,
};

export type JobsEnum = (typeof Jobs)[keyof typeof Jobs];
