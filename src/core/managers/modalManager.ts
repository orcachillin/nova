import { Client, Colors, EmbedBuilder, ModalSubmitInteraction } from "discord.js";
import Core from "../index.js";

export default class ModalManager {
  public modals: Map<string, Function> = new Map();

  constructor(private client: Client) {
    this.client.on("interactionCreate", (modal) => {
      if (!modal.isModalSubmit()) return;

      const modalFunc = this.findHandler(modal.customId);
      if (!modalFunc) {
        if (Core.config.get("showInteractionHasExpired")) {
          modal.reply({
            embeds: [
              new EmbedBuilder()
                .setTitle("Error")
                .setDescription(`This Modal has expired.`)
                .setColor(Colors.Red)
                .setFooter({ text: `modalId: ${modal.customId}` }),
            ],
            ephemeral: true,
          });
        }
        return;
      }
      modalFunc(modal);
    });
  }

  /**
   * Exact ids win. Otherwise the longest registered prefix (an id ending in
   * `:`) that the modal id starts with is used, so a handler can own a family
   * of unique ids, e.g. `nova:components:modal:item:`.
   */
  private findHandler(modalId: string): Function | undefined {
    const exact = this.modals.get(modalId);
    if (exact) return exact;

    let match: { id: string; handler: Function } | undefined;

    for (const [id, handler] of this.modals) {
      if (!id.endsWith(":")) continue;
      if (!modalId.startsWith(id)) continue;
      if (!match || id.length > match.id.length) match = { id, handler };
    }

    return match?.handler;
  }

  /**
   * Registers a handler. An id ending in `:` is a prefix and receives every
   * modal whose id starts with it.
   */
  public registerModal(id: string, callback: (interaction: ModalSubmitInteraction) => Promise<any>) {
    this.modals.set(id, callback);
  }

  public unregisterModal(id: string) {
    this.modals.delete(id);
  }
}
