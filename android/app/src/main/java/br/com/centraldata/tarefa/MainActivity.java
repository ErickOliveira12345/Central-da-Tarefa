
package br.com.centraldata.tarefa;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;
import br.com.centraldata.tarefa.plugins.GoogleDrivePlugin;
import br.com.centraldata.tarefa.plugins.PdfSavePlugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GoogleDrivePlugin.class);
        registerPlugin(PdfSavePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
