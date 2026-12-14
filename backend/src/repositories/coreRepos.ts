import { DbClient } from '../config/supabase';
import { IApiEndpointSpec, IIntegration, INotification, IProject, IUser } from '../models';
import { throwIfDbError } from './dbError';
import { mapIntegration, mapNotification, mapProject, mapUser } from './mappers';

export const userRepo = {
  async findById(db: DbClient, userId: string): Promise<IUser | null> {
    const { data, error } = await db.from('profiles').select('*').eq('id', userId).maybeSingle();
    throwIfDbError(error, 'Failed to fetch user profile');
    return data ? mapUser(data) : null;
  },

  async upsertProfile(
    db: DbClient,
    profile: {
      id: string;
      name: string;
      email: string;
      role?: IUser['role'];
      jobTitle?: string;
      themePreference?: 'dark' | 'light';
    }
  ): Promise<IUser> {
    const { data, error } = await db
      .from('profiles')
      .upsert(
        {
          id: profile.id,
          name: profile.name,
          email: profile.email,
          role: profile.role || 'qa_engineer',
          job_title: profile.jobTitle || 'QA Engineer',
          theme_preference: profile.themePreference || 'dark'
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();
    throwIfDbError(error, 'Failed to save user profile');
    return mapUser(data);
  },

  async updateProfile(
    db: DbClient,
    userId: string,
    patch: { name?: string; jobTitle?: string; themePreference?: 'dark' | 'light' }
  ): Promise<IUser | null> {
    const updates: Record<string, unknown> = {};
    if (patch.name !== undefined) updates.name = patch.name;
    if (patch.jobTitle !== undefined) updates.job_title = patch.jobTitle;
    if (patch.themePreference !== undefined) updates.theme_preference = patch.themePreference;

    const { data, error } = await db
      .from('profiles')
      .update(updates)
      .eq('id', userId)
      .select('*')
      .maybeSingle();
    throwIfDbError(error, 'Failed to update profile');
    return data ? mapUser(data) : null;
  }
};

export const projectRepo = {
  async list(
    db: DbClient,
    params: { userId: string; status?: string; environment?: string; page: number; limit: number }
  ): Promise<{ projects: IProject[]; total: number }> {
    const from = (params.page - 1) * params.limit;
    const to = from + params.limit - 1;

    let query = db
      .from('projects')
      .select('*', { count: 'exact' })
      .eq('user_id', params.userId)
      .order('created_at', { ascending: false })
      .range(from, to);

    if (params.status) query = query.eq('status', params.status);
    if (params.environment) query = query.eq('environment', params.environment);

    const { data, error, count } = await query;
    throwIfDbError(error, 'Failed to list projects');
    return {
      projects: (data || []).map((r) => mapProject(r, false)),
      total: count ?? 0
    };
  },

  async countByUser(db: DbClient, userId: string): Promise<number> {
    const { count, error } = await db
      .from('projects')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);
    throwIfDbError(error, 'Failed to count projects');
    return count ?? 0;
  },

  async findById(db: DbClient, projectId: string, userId: string, includeSecrets = false): Promise<IProject | null> {
    const { data, error } = await db
      .from('projects')
      .select('*')
      .eq('id', projectId)
      .eq('user_id', userId)
      .maybeSingle();
    throwIfDbError(error, 'Failed to load project');
    return data ? mapProject(data, includeSecrets) : null;
  },

  async create(
    db: DbClient,
    input: {
      userId: string;
      name: string;
      websiteUrl: string;
      description?: string;
      environment: IProject['environment'];
      authorizationConfirmed: boolean;
      authorizationConfirmedAt: Date;
    }
  ): Promise<IProject> {
    const { data, error } = await db
      .from('projects')
      .insert({
        user_id: input.userId,
        name: input.name,
        website_url: input.websiteUrl,
        description: input.description ?? '',
        environment: input.environment,
        authorization_confirmed: input.authorizationConfirmed,
        authorization_confirmed_at: input.authorizationConfirmedAt.toISOString(),
        status: 'active',
        api_endpoints: []
      })
      .select('*')
      .single();
    throwIfDbError(error, 'Failed to create project');
    return mapProject(data, false);
  },

  async update(
    db: DbClient,
    projectId: string,
    userId: string,
    patch: Partial<{
      name: string;
      websiteUrl: string;
      description: string;
      environment: IProject['environment'];
      status: IProject['status'];
      authorizationConfirmed: boolean;
      latestAnalysis: IProject['latestAnalysis'];
      apiEndpoints: IApiEndpointSpec[];
    }>
  ): Promise<IProject | null> {
    const updates: Record<string, unknown> = {};
    if (patch.name !== undefined) updates.name = patch.name;
    if (patch.websiteUrl !== undefined) updates.website_url = patch.websiteUrl;
    if (patch.description !== undefined) updates.description = patch.description;
    if (patch.environment !== undefined) updates.environment = patch.environment;
    if (patch.status !== undefined) updates.status = patch.status;
    if (patch.authorizationConfirmed !== undefined) updates.authorization_confirmed = patch.authorizationConfirmed;
    if (patch.latestAnalysis !== undefined) updates.latest_analysis = patch.latestAnalysis;
    if (patch.apiEndpoints !== undefined) updates.api_endpoints = patch.apiEndpoints;

    const { data, error } = await db
      .from('projects')
      .update(updates)
      .eq('id', projectId)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    throwIfDbError(error, 'Failed to update project');
    return data ? mapProject(data, false) : null;
  },

  async delete(db: DbClient, projectId: string, userId: string): Promise<boolean> {
    const { data, error } = await db
      .from('projects')
      .delete()
      .eq('id', projectId)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();
    throwIfDbError(error, 'Failed to delete project');
    return Boolean(data);
  }
};

export const integrationRepo = {
  async findByUserProvider(
    db: DbClient,
    userId: string,
    provider: IIntegration['provider'],
    includeSecret = false,
    onlyConnected = false
  ): Promise<IIntegration | null> {
    let query = db
      .from('integrations')
      .select('*')
      .eq('user_id', userId)
      .eq('provider', provider);
    if (onlyConnected) query = query.eq('status', 'connected');

    const { data, error } = await query.maybeSingle();
    throwIfDbError(error, 'Failed to fetch integration');
    return data ? mapIntegration(data, includeSecret) : null;
  },

  async upsertGithub(
    db: DbClient,
    input: {
      userId: string;
      label: string;
      encryptedToken: string;
      metadata: Record<string, unknown>;
    }
  ): Promise<IIntegration> {
    const existing = await this.findByUserProvider(db, input.userId, 'github', false, false);
    if (existing) {
      const { data, error } = await db
        .from('integrations')
        .update({
          label: input.label,
          encrypted_token: input.encryptedToken,
          status: 'connected',
          metadata: input.metadata
        })
        .eq('id', existing._id)
        .eq('user_id', input.userId)
        .select('*')
        .single();
      throwIfDbError(error, 'Failed to update GitHub integration');
      return mapIntegration(data, false);
    }

    const { data, error } = await db
      .from('integrations')
      .insert({
        user_id: input.userId,
        provider: 'github',
        label: input.label,
        encrypted_token: input.encryptedToken,
        status: 'connected',
        metadata: input.metadata
      })
      .select('*')
      .single();
    throwIfDbError(error, 'Failed to save GitHub integration');
    return mapIntegration(data, false);
  },

  async updateMetadata(
    db: DbClient,
    integrationId: string,
    userId: string,
    metadata: Record<string, unknown>
  ): Promise<IIntegration> {
    const { data, error } = await db
      .from('integrations')
      .update({ metadata })
      .eq('id', integrationId)
      .eq('user_id', userId)
      .select('*')
      .single();
    throwIfDbError(error, 'Failed to update integration metadata');
    return mapIntegration(data, false);
  },

  async deleteByUserProvider(db: DbClient, userId: string, provider: IIntegration['provider']): Promise<void> {
    const { error } = await db.from('integrations').delete().eq('user_id', userId).eq('provider', provider);
    throwIfDbError(error, 'Failed to delete integration');
  }
};

export const notificationRepo = {
  async listRecent(db: DbClient, userId: string, limit = 30): Promise<INotification[]> {
    const { data, error } = await db
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);
    throwIfDbError(error, 'Failed to list notifications');
    return (data || []).map(mapNotification);
  },

  async countUnread(db: DbClient, userId: string): Promise<number> {
    const { count, error } = await db
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('read', false);
    throwIfDbError(error, 'Failed to count unread notifications');
    return count ?? 0;
  },

  async create(
    db: DbClient,
    input: {
      userId: string;
      projectId?: string;
      type: INotification['type'];
      title: string;
      message: string;
      link?: string;
    }
  ): Promise<INotification> {
    const { data, error } = await db
      .from('notifications')
      .insert({
        user_id: input.userId,
        project_id: input.projectId ?? null,
        type: input.type,
        title: input.title,
        message: input.message,
        link: input.link ?? null,
        read: false
      })
      .select('*')
      .single();
    throwIfDbError(error, 'Failed to create notification');
    return mapNotification(data);
  },

  async markRead(db: DbClient, notificationId: string, userId: string): Promise<INotification | null> {
    const { data, error } = await db
      .from('notifications')
      .update({ read: true })
      .eq('id', notificationId)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    throwIfDbError(error, 'Failed to mark notification as read');
    return data ? mapNotification(data) : null;
  },

  async markAllRead(db: DbClient, userId: string): Promise<void> {
    const { error } = await db
      .from('notifications')
      .update({ read: true })
      .eq('user_id', userId)
      .eq('read', false);
    throwIfDbError(error, 'Failed to mark all notifications as read');
  }
};
