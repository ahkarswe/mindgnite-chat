<?php
/**
 * Plugin Name: Mindgnite AI Chat
 * Description: Lightweight bilingual (Myanmar & English) AI knowledge chat widget connecting to the external Mindgnite chatbot backend.
 * Version: 1.0.0
 * Author: Mindgnite
 * License: MIT
 */

defined('ABSPATH') || exit;

define('MINDGNITE_CHAT_VERSION', '1.0.0');
define('MINDGNITE_CHAT_OPTION_URL', 'mindgnite_chat_backend_url');
define('MINDGNITE_CHAT_OPTION_LANG', 'mindgnite_chat_default_language');

add_action('admin_menu', function () {
    add_options_page(
        'Mindgnite AI Chat',
        'Mindgnite AI Chat',
        'manage_options',
        'mindgnite-ai-chat',
        'mindgnite_chat_render_settings_page'
    );
});

add_action('admin_init', function () {
    register_setting('mindgnite_chat_settings', MINDGNITE_CHAT_OPTION_URL, [
        'type'              => 'string',
        'sanitize_callback' => 'esc_url_raw',
        'default'           => 'https://chat.mindgnite.com/chat',
    ]);

    register_setting('mindgnite_chat_settings', MINDGNITE_CHAT_OPTION_LANG, [
        'type'              => 'string',
        'sanitize_callback' => function ($val) {
            return in_array($val, ['auto', 'my', 'en'], true) ? $val : 'auto';
        },
        'default'           => 'auto',
    ]);
});

function mindgnite_chat_render_settings_page() {
    if (!current_user_can('manage_options')) {
        return;
    }
    $backend_url  = get_option(MINDGNITE_CHAT_OPTION_URL, 'https://chat.mindgnite.com/chat');
    $default_lang = get_option(MINDGNITE_CHAT_OPTION_LANG, 'auto');
    ?>
    <div class="wrap">
        <h1>Mindgnite AI Chat Settings</h1>
        <form method="post" action="options.php">
            <?php settings_fields('mindgnite_chat_settings'); ?>
            <table class="form-table" role="presentation">
                <tr>
                    <th scope="row"><label for="mindgnite_chat_backend_url">Chatbot Backend Endpoint URL</label></th>
                    <td>
                        <input
                            type="url"
                            id="mindgnite_chat_backend_url"
                            name="<?php echo esc_attr(MINDGNITE_CHAT_OPTION_URL); ?>"
                            value="<?php echo esc_attr($backend_url); ?>"
                            class="regular-text"
                            placeholder="https://chat.mindgnite.com/chat"
                            required
                        />
                        <p class="description">Public HTTPS endpoint of the external Mindgnite chatbot container (POST /chat). Never enter API keys here.</p>
                    </td>
                </tr>
                <tr>
                    <th scope="row"><label for="mindgnite_chat_default_language">Default Language</label></th>
                    <td>
                        <select id="mindgnite_chat_default_language" name="<?php echo esc_attr(MINDGNITE_CHAT_OPTION_LANG); ?>">
                            <option value="auto" <?php selected($default_lang, 'auto'); ?>>Auto-detect (Myanmar / English)</option>
                            <option value="my" <?php selected($default_lang, 'my'); ?>>Myanmar (my)</option>
                            <option value="en" <?php selected($default_lang, 'en'); ?>>English (en)</option>
                        </select>
                    </td>
                </tr>
            </table>
            <?php submit_button(); ?>
        </form>
    </div>
    <?php
}

add_action('wp_enqueue_scripts', function () {
    if (is_admin()) {
        return;
    }

    $backend_url = get_option(MINDGNITE_CHAT_OPTION_URL, 'https://chat.mindgnite.com/chat');
    if (empty($backend_url)) {
        return;
    }

    wp_enqueue_style(
        'mindgnite-chat-css',
        plugin_dir_url(__FILE__) . 'assets/chat.css',
        [],
        MINDGNITE_CHAT_VERSION
    );

    wp_enqueue_script(
        'mindgnite-chat-js',
        plugin_dir_url(__FILE__) . 'assets/chat.js',
        [],
        MINDGNITE_CHAT_VERSION,
        true
    );

    wp_localize_script('mindgnite-chat-js', 'MindgniteChatConfig', [
        'endpoint'        => esc_url_raw($backend_url),
        'defaultLanguage' => get_option(MINDGNITE_CHAT_OPTION_LANG, 'auto'),
    ]);
});
