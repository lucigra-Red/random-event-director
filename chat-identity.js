export function chatIdentity(ctx) {
    const id = ctx?.getCurrentChatId?.() ?? ctx?.chatId;
    if (!id || !ctx?.chatMetadata || !Array.isArray(ctx.chat)) return null;
    const owner = ctx.groupId != null ? `group:${ctx.groupId}`
        : `character:${ctx.characters?.[ctx.characterId]?.avatar ?? ctx.characterId}`;
    return `${owner}/${id}`;
}
