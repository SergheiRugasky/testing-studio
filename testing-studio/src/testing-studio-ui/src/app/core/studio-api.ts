import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { CommandRequest, EngineConfig, JobSnapshot, RunDetail, RunOverview } from './models';

@Injectable({providedIn: 'root'})
export class StudioApi {
  private readonly http = inject(HttpClient);
  private readonly headers = new HttpHeaders({'X-Testing-Studio':'local'});

  config(): Promise<EngineConfig> { return firstValueFrom(this.http.get<EngineConfig>('/api/config')); }
  runs(): Promise<RunOverview[]> { return firstValueFrom(this.http.get<RunOverview[]>('/api/runs')); }
  detail(id: string): Promise<RunDetail> { return firstValueFrom(this.http.get<RunDetail>('/api/runs/'+encodeURIComponent(id))); }
  spec(id: string): Promise<string> { return firstValueFrom(this.http.get('/api/runs/'+encodeURIComponent(id)+'/spec',{responseType:'text'})); }
  current(): Promise<JobSnapshot | null> { return firstValueFrom(this.http.get<JobSnapshot | null>('/api/jobs/current')); }
  start(command: CommandRequest): Promise<JobSnapshot> {
    return firstValueFrom(this.http.post<JobSnapshot>('/api/jobs',command,{headers:this.headers}));
  }
  project(id: string): Promise<Record<string, string>> {
    return firstValueFrom(this.http.get<Record<string,string>>('/api/runs/'+encodeURIComponent(id)+'/project'));
  }
  validateDestination(destination: string, runId: string): Promise<{directory: string; output: string}> {
    return firstValueFrom(this.http.post<{directory: string; output: string}>('/api/output/validate',{destination,runId},{headers:this.headers}));
  }
  cancel(id: string): Promise<unknown> {
    return firstValueFrom(this.http.post('/api/jobs/'+encodeURIComponent(id)+'/cancel',null,{headers:this.headers}));
  }
}
