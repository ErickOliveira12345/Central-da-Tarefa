
package br.com.centraldata.tarefa.plugins;

import android.content.Intent;
import android.net.Uri;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.OutputStream;

@CapacitorPlugin(name = "PdfSave")
public class PdfSavePlugin extends Plugin {

    @PluginMethod
    public void save(PluginCall call) {
        String fileName = call.getString("fileName");
        String base64 = call.getString("base64");

        if (fileName == null || base64 == null) {
            call.reject("Nome ou conteúdo do PDF não informado.");
            return;
        }

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/pdf");
        intent.putExtra(Intent.EXTRA_TITLE, fileName);

        startActivityForResult(call, intent, "saveResult");
    }

    @ActivityCallback
    private void saveResult(PluginCall call, ActivityResult result) {
        if (call == null) return;

        if (result.getResultCode() != android.app.Activity.RESULT_OK) {
            call.reject("Salvamento cancelado.");
            return;
        }

        Uri uri = result.getData() != null
            ? result.getData().getData()
            : null;

        if (uri == null) {
            call.reject("Local de salvamento não informado.");
            return;
        }

        String base64 = call.getString("base64");

        try {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);

            try (OutputStream output = getContext()
                .getContentResolver()
                .openOutputStream(uri)) {

                if (output == null) {
                    call.reject("Não foi possível salvar o PDF.");
                    return;
                }

                output.write(bytes);
                output.flush();
            }

            call.resolve();
        } catch (Exception e) {
            call.reject("Erro ao salvar PDF: " + e.getMessage());
        }
    }
}
